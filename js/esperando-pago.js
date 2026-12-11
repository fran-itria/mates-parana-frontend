const API_BASE = "https://matesparana-backend-production.up.railway.app";

/* =========================================================
   LOCAL STORAGE
========================================================= */

const lastOrder = JSON.parse(localStorage.getItem("lastOrder"));

const shipping = JSON.parse(localStorage.getItem("shipping"));

const trackingToken = localStorage.getItem("trackingToken");

const lastOrderId = localStorage.getItem("lastOrderId");

const paymentConfirmed = localStorage.getItem("paymentConfirmed") === "true";

const transferInfo = JSON.parse(localStorage.getItem("transferInfo"));

/* =========================================================
   SEGUIMIENTO DEL PAGO (CELULARES)
========================================================= */

/*
 * En el celular la pestaña queda congelada mientras el usuario
 * está en la billetera virtual: el socket se cae y el evento
 * "order:payment-approved" se pierde.
 *
 * Por eso, además del socket, el estado del pago se vuelve a
 * consultar al volver a la pestaña y cada POLL_INTERVAL_MS.
 */

const POLL_INTERVAL_MS = 10000;

/*
 * Clave nueva (no reemplaza ninguna de las que ya se guardan).
 *
 * Si el navegador descarta la pestaña y al recargar el backend
 * no responde, esto permite seguir mostrando el pago confirmado.
 */

const APPROVED_ORDERS_KEY = "paymentApprovedOrders";

let socket = null;

let pollIntervalId = null;

let pagoYaConfirmado = false;

let revisandoEstado = false;

/* =========================================================
   DEBUG
========================================================= */

/* =========================================================
   VALIDACIÓN
========================================================= */

if (!lastOrderId || !lastOrder) {
  window.location.href = "checkout.html";
}

/* =========================================================
   INICIAR
========================================================= */

document.addEventListener("DOMContentLoaded", iniciar);

async function iniciar() {
  try {
    /* =====================================================
       OBTENER ORDEN ACTUALIZADA DESDE EL BACKEND
    ===================================================== */

    fetch(`${API_BASE}/orders/oneOrder/${lastOrderId}`)
      .then((res) => {
        return res.text();
      })
      .then((data) => {})
      .catch((error) => {});

    const order = await obtenerOrdenActualizada();

    /* =====================================================
       GUARDAR ORDEN ACTUALIZADA
    ===================================================== */

    localStorage.setItem("lastOrder", JSON.stringify(order));

    /* =====================================================
       MOSTRAR ORDEN
    ===================================================== */

    mostrarOrden(order);

    /* =====================================================
       TARJETA
    ===================================================== */

    if (order.paymentMethod === "card") {
      /*
       * El pago con tarjeta ya fue aprobado
       * antes de llegar a esta página.
       */

      mostrarPagoAprobado();

      localStorage.removeItem("paymentConfirmed");
      localStorage.removeItem("trackingToken");

      return;
    }

    /* =====================================================
       TRANSFERENCIA
    ===================================================== */

    if (order.paymentMethod === "transfer") {
      /*
       * Mostrar datos bancarios.
       */

      mostrarDatosTransferencia(order);

      /* ===================================================
         ¿YA ESTÁ PAGADA?
      =================================================== */

      if (esPagoAprobado(order.paymentStatus) || pagoAprobadoEnStorage()) {
        aplicarPagoAprobado();

        return;
      }

      /* ===================================================
         PAGO PENDIENTE
      =================================================== */

      mostrarPagoPendiente();

      /* ===================================================
         SOCKET + RECONSULTA
      =================================================== */

      iniciarSeguimiento();

      return;
    }
  } catch (error) {}
}

/* =========================================================
   MOSTRAR ORDEN
========================================================= */

function mostrarOrden(order) {
  /* =======================================================
     NÚMERO DE PEDIDO
  ======================================================= */

  const orderNumber = document.getElementById("orderNumber");

  if (orderNumber) {
    orderNumber.textContent = "#" + (order.orderNumber || "0000");
  }

  /* =======================================================
     MÉTODO DE PAGO
  ======================================================= */

  const paymentMethod = document.getElementById("paymentMethod");

  if (order.paymentMethod === "card") {
    const p = document.createElement("p");
    const cuotes = document.createElement("p");

    // Recuperamos las cuotas elegidas por el cliente.
    const installments = Number(
      order.installments ||
        lastOrder?.installments ||
        localStorage.getItem("lastOrderInstallments") ||
        3
    );

    // Calculamos el importe de cada cuota.
    const installmentAmount = Math.ceil(order.amount / installments);

    p.textContent = `${installments} ${
      installments === 1 ? "cuota" : "cuotas"
    }`;

    p.style.marginTop = "10px";

    cuotes.textContent = `$${installmentAmount.toLocaleString("es-AR")} c/u`;
    cuotes.style.marginTop = "10px";

    paymentMethod.textContent = "Tarjeta";
    paymentMethod.appendChild(p);
    paymentMethod.appendChild(cuotes);
  }

  /* =======================================================
     ENTREGA
  ======================================================= */

  const deliveryMethod = document.getElementById("deliveryMethod");

  if (order.delivered.method.includes("Correo Argentino")) {
    const split = order.delivered.method.split("-");
    const text1 = split[0].replace("Shipping", "");
    const p1 = document.createElement("p");
    p1.textContent = text1;
    const p2 = document.createElement("p");
    p2.textContent = split[2];
    p2.style.marginTop = "10px";

    deliveryMethod.textContent = "";
    deliveryMethod.appendChild(p1);
    deliveryMethod.appendChild(p2);
  } else {
    deliveryMethod.textContent = obtenerTextoEntrega(order);
  }

  /* =======================================================
     ESTADO DEL PAGO
  ======================================================= */

  mostrarEstadoPago(order.paymentStatus);

  /* =======================================================
     PRODUCTOS
  ======================================================= */

  mostrarProductos(order.orderProducts || []);
  mostrarPromociones(order.promotionId || []);

  /* =======================================================
     TOTALES
  ======================================================= */

  mostrarTotales(order);
}

/* =========================================================
   ESTADO DEL PAGO
========================================================= */

function mostrarEstadoPago(status) {
  const element = document.getElementById("paymentStatus");

  if (!element) return;

  if (status === "approved" || status === "received") {
    element.textContent = "Aprobado";

    return;
  }

  if (status === "pending") {
    element.textContent = "⏳ Pendiente";

    return;
  }

  if (status === "rejected") {
    element.textContent = "❌ Rechazado";

    return;
  }

  element.textContent = status || "-";
}

/* =========================================================
   DATOS DE TRANSFERENCIA
========================================================= */

function mostrarDatosTransferencia(order) {
  const section = document.getElementById("transferSection");

  if (!section) return;

  /*
   * Mostrar sección.
   */

  section.classList.remove("hidden");

  /*
   * Verificar información.
   */

  if (!transferInfo) {
    return;
  }

  /* =======================================================
     IMPORTE
  ======================================================= */

  const amount = Number(transferInfo.price ?? order.amount ?? 0);

  const transferAmount = document.getElementById("transferAmount");

  if (transferAmount) {
    transferAmount.textContent = "$" + amount.toLocaleString("es-AR");
  }

  /* =======================================================
     ALIAS
  ======================================================= */

  const alias = document.getElementById("transferAlias");

  if (alias) {
    alias.textContent = transferInfo.alias || "-";
  }

  /* =======================================================
   COPIAR IMPORTE Y ALIAS
======================================================= */

  document.querySelectorAll(".copy-btn").forEach((button) => {
    button.addEventListener("click", async () => {
      const targetId = button.dataset.copyTarget;
      const target = document.getElementById(targetId);

      if (!target) return;

      let textToCopy = target.textContent.trim();

      // Si es el importe, eliminamos el símbolo $
      if (targetId === "transferAmount") {
        textToCopy = textToCopy.replace("$", "").trim();
      }

      try {
        await navigator.clipboard.writeText(textToCopy);

        const originalContent = button.textContent;

        button.textContent = "✓";
        button.classList.add("copied");

        setTimeout(() => {
          button.textContent = originalContent;
          button.classList.remove("copied");
        }, 1500);
      } catch (error) {}
    });
  });

  /* =======================================================
     CVU
  ======================================================= */

  const cvu = document.getElementById("transferCvu");

  if (cvu) {
    cvu.textContent = transferInfo.cvu || "-";
  }

  /* =======================================================
     BENEFICIARIO
  ======================================================= */

  const holder = document.getElementById("transferHolder");

  if (holder) {
    holder.textContent = transferInfo.beneficiario || "-";
  }

  /* =======================================================
     CUIT
  ======================================================= */

  const cuit = document.getElementById("transferCuit");

  if (cuit) {
    /*
     * Formateamos:
     *
     * 20433498454
     *
     * como:
     *
     * 20-43349845-4
     */

    const rawCuit = String(transferInfo.cuit || "").replace(/\D/g, "");

    if (rawCuit.length === 11) {
      cuit.textContent = `${rawCuit.slice(0, 2)}-${rawCuit.slice(
        2,
        10
      )}-${rawCuit.slice(10)}`;
    } else {
      cuit.textContent = transferInfo.cuit || "-";
    }
  }

  /* =======================================================
     VENCIMIENTO
  ======================================================= */

  const expirationContainer = document.getElementById(
    "transferExpirationContainer"
  );

  const expiration = document.getElementById("transferExpiration");

  if (transferInfo.expirationTime) {
    if (expiration) {
      expiration.textContent = transferInfo.expirationTime;
    }

    if (expirationContainer) {
      expirationContainer.classList.remove("hidden");
    }
  }
}

/* =========================================================
   PAGO APROBADO
========================================================= */

function mostrarPagoAprobado() {
  // Tracking: "purchase" una sola vez por orden
  window.MPTrack?.purchaseFromPending(lastOrderId);

  const icon = document.getElementById("orderIcon");

  const title = document.getElementById("orderTitle");

  const message = document.getElementById("orderMessage");

  const pending = document.getElementById("pendingMessage");

  if (icon) {
    icon.textContent = "✓";
  }

  if (title) {
    title.textContent = "¡Gracias por tu compra!";
  }

  if (message) {
    message.textContent =
      "Tu pago fue confirmado y estamos preparando tu pedido.";
  }

  if (pending) {
    pending.classList.add("hidden");
  }

  /*
   * Ocultar datos de transferencia
   * cuando el pago ya fue confirmado.
   */

  const transferSection = document.getElementById("transferSection");

  if (transferSection) {
    transferSection.classList.add("hidden");
  }

  /*
   * Mostrar botones.
   */

  const accountButton = document.getElementById("accountButton");

  const homeButton = document.getElementById("homeButton");

  if (accountButton) {
    accountButton.classList.remove("hidden");
  }

  if (homeButton) {
    homeButton.classList.remove("hidden");
  }
}

/* =========================================================
   PAGO PENDIENTE
========================================================= */

function mostrarPagoPendiente() {
  const icon = document.getElementById("orderIcon");

  const title = document.getElementById("orderTitle");

  const message = document.getElementById("orderMessage");

  const pending = document.getElementById("pendingMessage");

  if (icon) {
    icon.textContent = "⏳";
  }

  if (title) {
    title.textContent = "Pedido pendiente";
  }

  if (message) {
    message.textContent =
      "Tu pedido fue creado correctamente. Realizá la transferencia para confirmar tu compra.";
  }

  if (pending) {
    pending.classList.remove("hidden");
  }
}

/* =========================================================
   SEGUIMIENTO DEL PAGO
========================================================= */

function esPagoAprobado(status) {
  return status === "approved" || status === "received";
}

/* ---------------------------------------------------------
   MARCA LOCAL DE PAGO APROBADO
--------------------------------------------------------- */

function leerPagosAprobados() {
  try {
    const parsed = JSON.parse(localStorage.getItem(APPROVED_ORDERS_KEY));

    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    /*
     * Un JSON corrupto no puede romper la pantalla.
     */

    return [];
  }
}

function pagoAprobadoEnStorage() {
  return leerPagosAprobados().some((id) => String(id) === String(lastOrderId));
}

function marcarPagoAprobadoEnStorage() {
  try {
    const ids = leerPagosAprobados().filter(
      (id) => String(id) !== String(lastOrderId)
    );

    ids.push(String(lastOrderId));

    /*
     * Guardamos solo las últimas órdenes para no
     * dejar crecer la clave indefinidamente.
     */

    localStorage.setItem(APPROVED_ORDERS_KEY, JSON.stringify(ids.slice(-10)));
  } catch (error) {
    /*
     * El modo privado de iOS puede rechazar la escritura.
     */
  }
}

/* ---------------------------------------------------------
   APLICAR PAGO APROBADO
--------------------------------------------------------- */

function aplicarPagoAprobado() {
  /*
   * El aviso puede llegar por el socket y por la reconsulta
   * a la vez: confirmamos una sola vez.
   */

  if (pagoYaConfirmado) return;

  pagoYaConfirmado = true;

  marcarPagoAprobadoEnStorage();

  mostrarEstadoPago("approved");

  mostrarPagoAprobado();

  localStorage.removeItem("trackingToken");
  localStorage.removeItem("transferInfo");

  detenerSeguimiento();
}

/* ---------------------------------------------------------
   RECONSULTA HTTP
--------------------------------------------------------- */

async function revisarEstadoPago() {
  if (pagoYaConfirmado || revisandoEstado) return;

  revisandoEstado = true;

  try {
    const order = await obtenerOrdenActualizada();

    if (esPagoAprobado(order.paymentStatus)) {
      localStorage.setItem("lastOrder", JSON.stringify(order));

      aplicarPagoAprobado();
    }
  } catch (error) {
    /*
     * Es un chequeo de respaldo: si falla se reintenta
     * en el próximo ciclo.
     */
  } finally {
    revisandoEstado = false;
  }
}

function revisarSiVisible() {
  if (document.visibilityState === "visible") {
    revisarEstadoPago();
  }
}

/* ---------------------------------------------------------
   INICIAR / DETENER
--------------------------------------------------------- */

function iniciarSeguimiento() {
  if (trackingToken) {
    conectarSocket();
  }

  /*
   * El navegador congela los timers en segundo plano, así que
   * el intervalo no corre mientras el usuario está en la
   * billetera: al volver hay que consultar enseguida.
   */

  document.addEventListener("visibilitychange", revisarSiVisible);

  window.addEventListener("focus", revisarSiVisible);

  window.addEventListener("online", revisarSiVisible);

  window.addEventListener("pageshow", revisarSiVisible);

  pollIntervalId = setInterval(revisarSiVisible, POLL_INTERVAL_MS);
}

function detenerSeguimiento() {
  if (pollIntervalId) {
    clearInterval(pollIntervalId);

    pollIntervalId = null;
  }

  document.removeEventListener("visibilitychange", revisarSiVisible);

  window.removeEventListener("focus", revisarSiVisible);

  window.removeEventListener("online", revisarSiVisible);

  window.removeEventListener("pageshow", revisarSiVisible);

  if (socket) {
    socket.disconnect();

    socket = null;
  }
}

/* =========================================================
   SOCKET
========================================================= */

function conectarSocket() {
  if (typeof io !== "function") {
    return;
  }

  socket = io(`${API_BASE}/orders`, {
    auth: {
      trackingToken,
    },

    /*
     * Sin "polling" de respaldo, las redes móviles que bloquean
     * el upgrade a WebSocket se quedan directamente sin conexión.
     */

    transports: ["websocket", "polling"],
  });

  socket.on("connect", () => {
    /*
     * Puede ser una reconexión tras volver de la billetera:
     * el evento ya pudo haberse emitido mientras estábamos caídos.
     */

    revisarEstadoPago();
  });

  socket.on("connect_error", (error) => {});

  socket.on("disconnect", (reason) => {});

  socket.on("order:payment-approved", (event) => {
    /*
     * Verificar que el evento
     * pertenece a esta orden.
     */

    if (String(event.orderId) !== String(lastOrderId)) {
      return;
    }

    /*
     * Confirmamos siempre contra el backend.
     */

    revisarEstadoPago();
  });
}

/* =========================================================
   OBTENER ORDEN ACTUALIZADA
========================================================= */

async function obtenerOrdenActualizada() {
  const url = `${API_BASE}/orders/oneOrder/${lastOrderId}`;
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    });
    if (!res.ok) {
      throw new Error(`Error HTTP ${res.status}`);
    }
    const data = await res.json();
    /* * El backend puede devolver: * * { * order: {...} * } * * o directamente: * * { * id: "...", * products: [...] * } */ const order =
      data.order ?? data;
    return order;
  } catch (error) {
    /* * Si el backend falla pero tenemos * la orden guardada en localStorage, * usamos esa como respaldo. */ if (
      lastOrder
    ) {
      /* * Por si lastOrder también viene como: * * { order: {...} } */ return (
        lastOrder.order ?? lastOrder
      );
    }
    throw error;
  }
}

/* =========================================================
   PRODUCTOS
========================================================= */

function mostrarProductos(products) {
  const container = document.getElementById("orderProducts");

  if (!container) return;

  // container.innerHTML = "";

  if (!Array.isArray(products) || !products.length) {
    container.innerHTML = "<p>No se encontraron productos.</p>";

    return;
  }

  products
    .filter((p) => !p.promotion)
    .forEach((item) => {
      const quantity = item.quantity || item.qty || 1;

      const product = item.product || item;

      const name = product.name || item.name || item.productName || "Producto";

      const price = Number(
        item.cardPriceWhenOrderCreated ??
          item.discountedPriceWhenOrderCreated ??
          item.priceWhenOrderCreated ??
          0
      );

      let varietyHTML = "";

      if (item.varity) {
        if (item.varity.type) {
          varietyHTML += `
            <span>
              Tipo: ${item.varity.type}
            </span>
          `;
        }

        if (item.varity.color) {
          varietyHTML += `
            <span>
              Color: ${item.varity.color}
            </span>
          `;
        }
      }

      const productHTML = document.createElement("div");

      productHTML.className = "order-product";

      productHTML.innerHTML = `

        <div class="product-info">

          <strong>
            ${name}
          </strong>

          ${
            varietyHTML
              ? `
                <div class="product-variety">
                  ${varietyHTML}
                </div>
              `
              : ""
          }

          <span>
            Cantidad: ${quantity}
          </span>

        </div>

        <strong>
          $${price.toLocaleString("es-AR")}
        </strong>

      `;

      container.appendChild(productHTML);
    });
}

function mostrarPromociones(promos) {
  const container = document.getElementById("orderProducts");

  if (!container) return;

  // container.innerHTML = "";

  if (!Array.isArray(promos) || !promos.length) {
    container.innerHTML = "<p>No se encontraron productos.</p>";

    return;
  }

  promos.forEach((item) => {
    const quantity = item.quantity || item.qty || 1;

    const product = item.product || item;

    const name = product.name || item.name || item.productName || "Producto";

    let price = 0;
    if (lastOrder.paymentMethod == "transfer")
      price = Number(item.discountedPrice ?? item.price ?? 0);
    else if (lastOrder.paymentMethod == "card") {
      price = Number(item.cardPrice ?? 0);
    }

    let varietyHTML = "";

    if (item.defaultSelected.select) {
      if (item.select.type) {
        varietyHTML += `
            <span>
              Tipo: ${item.select.type}
            </span>
          `;
      }

      if (item.select.color) {
        varietyHTML += `
            <span>
              Color: ${item.select.color}
            </span>
          `;
      }
    }

    const productHTML = document.createElement("div");

    productHTML.className = "order-product";

    productHTML.innerHTML = `

        <div class="product-info">

          <strong>
            ${name}
          </strong>

          ${
            varietyHTML
              ? `
                <div class="product-variety">
                  ${varietyHTML}
                </div>
              `
              : ""
          }

          <span>
            Cantidad: ${quantity}
          </span>

        </div>

        <strong>
          $${price.toLocaleString("es-AR")}
        </strong>

      `;

    container.appendChild(productHTML);
  });
}

/* =========================================================
   TOTALES
========================================================= */

function mostrarTotales(order) {
  const total = Number(order.amount || 0);

  let shippingPrice = 0;

  /*
   * Primero intentamos obtener
   * el envío de la orden.
   */
  if (order.delivered.price) {
    shippingPrice = Number(order.delivered.price || 0);
  } else if (shipping) {
    shippingPrice = Number(shipping.price || 0);
  }

  const subtotal = Math.max(0, total - shippingPrice);

  const subtotalElement = document.getElementById("orderSubtotal");

  const shippingElement = document.getElementById("orderShipping");
  const shippingElementContainer =
    document.getElementsByClassName("summary-row");

  const totalElement = document.getElementById("orderTotal");

  if (subtotalElement) {
    subtotalElement.textContent = "$" + subtotal.toLocaleString("es-AR");
  }

  if (shippingElement && shippingPrice) {
    shippingElement.textContent = "$" + shippingPrice.toLocaleString("es-AR");
  } else {
    shippingElementContainer[1].style.visibility = "hidden";
    shippingElementContainer[1].remove();
  }

  if (totalElement) {
    totalElement.textContent = "$" + total.toLocaleString("es-AR");
    totalElement.style.paddingBlock = "0px";
  }
}

/* =========================================================
   ENTREGA
========================================================= */

function obtenerTextoEntrega(order) {
  const delivered = order.delivered;

  if (!delivered) {
    return "A coordinar";
  }

  /*
   * Si es texto.
   */

  if (typeof delivered === "string") {
    if (delivered === "pickup") {
      return "Retiro en local";
    }

    if (delivered === "shipping") {
      return "Envío";
    }

    return delivered;
  }

  /*
   * Si es objeto.
   */

  if (typeof delivered === "object") {
    /*
     * Tu backend actualmente
     * utiliza "method".
     */

    if (
      delivered.method == "Sucursal Casa Central" ||
      delivered.method == "Sucursal Urquiza"
    ) {
      return `Retiro en ${delivered.method}`;
    }

    if (delivered.method === "Cadete") {
      return "Envío por cadete";
    }

    if (delivered.type === "pickup") {
      return "Retiro en local";
    }

    if (delivered.type === "shipping") {
      return "Envío";
    }

    if (delivered.name) {
      return delivered.name;
    }

    if (delivered.description) {
      return delivered.description;
    }
  }

  return "A coordinar";
}

/* =========================================================
   BOTONES
========================================================= */

document.getElementById("accountButton")?.addEventListener("click", () => {
  window.location.href = "mi-cuenta.html";
});

document.getElementById("homeButton")?.addEventListener("click", () => {
  window.location.href = "index.html";
});
