import { mostrarAlertaStock } from "./stockAlert.js";
document.addEventListener("DOMContentLoaded", () => {
  const API_BASE = "https://matesparana-backend-production.up.railway.app";

  // USER ID de prueba (hasta que tengas login real)
  const user = JSON.parse(localStorage.getItem("user"));
  const USER_ID = user?.id || null;

  let backendCartId = localStorage.getItem("backendCartId");
  const cartButton = document.getElementById("cartButton");

  if (!cartButton) {
    return;
  }
  const cartPanel = document.getElementById("cartPanel");
  const cartOverlay = document.getElementById("cartOverlay");
  const closeCart = document.getElementById("closeCart");

  const cartContent = document.getElementById("cartContent");
  const cartSubtotal = document.getElementById("cartSubtotal");

  const cartTotalBottom = document.getElementById("cartTotalBottom");
  const cartShipping = document.getElementById("cartShipping");
  const cartShippingLabel = document.getElementById("cartShippingLabel");

  const cartShippingRow = document.getElementById("cartShippingRow");
  const cartCount = document.getElementById("cartCount");
  const freeShipping = document.getElementById("freeShipping");

  if (!cartContent || !cartSubtotal || !cartTotalBottom) {
    return;
  }

  async function ensureBackendCart() {
    if (backendCartId) return backendCartId;

    const res = await fetch(`${API_BASE}/carts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: USER_ID }),
    });

    if (!res.ok) {
      return null;
    }

    const data = await res.json();
    backendCartId = data.id;
    localStorage.setItem("backendCartId", backendCartId);

    return backendCartId;

    if (!USER_ID) {
      return null;
    }
  }

  function touchBackendCart() {
    const cartId = localStorage.getItem("backendCartId");
    if (!cartId) return;

    fetch(`${API_BASE}/carts/actividad`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: cartId }),
    }).catch((err) => {});
  }

  let cart = JSON.parse(localStorage.getItem("cart")) || [];

  //agregado para que el carrito no permita agregar si no hay stock del producto:

  function obtenerStockTotal(stock) {
    if (!Array.isArray(stock)) return 0;

    return stock.reduce((total, sucursal) => {
      return total + (Number(sucursal.quantity) || 0);
    }, 0);
  }

  //==========================================================================

  let shipping = JSON.parse(localStorage.getItem("shipping"));

  if (cartButton && cartPanel && cartOverlay) {
    cartButton.addEventListener("click", () => {
      if (cartPanel.classList.contains("active")) {
        close();
      } else {
        cartPanel.classList.add("active");
        cartOverlay.classList.add("active");

        window.MPTrack?.viewCart(cart);
      }
    });
  }

  if (closeCart) {
    closeCart.addEventListener("click", close);
  }

  if (cartOverlay) {
    cartOverlay.addEventListener("click", close);
  }

  function close() {
    cartPanel.classList.remove("active");
    cartOverlay.classList.remove("active");
  }

  function saveCart() {
    localStorage.setItem("cart", JSON.stringify(cart));
    renderCart();
  }

  function renderCart() {
    cartContent.innerHTML = "";

    if (cart.length === 0) {
      cartContent.innerHTML = `<p>El carrito de compras está vacío.</p>`;
      cartSubtotal.textContent = "$0";
      cartTotalBottom.textContent = "$0";
      cartTotalBottom.textContent = "$0";
      if (cartCount) {
        cartCount.textContent = 0;
      }
      freeShipping.classList.add("hidden");
      return;
    }

    let subtotal = 0;
    let totalItems = 0;

    cart.forEach((item) => {
      const unitPrice =
        (item.discountedPrice || item.price) + (item.engravingPrice || 0);
      subtotal += unitPrice * item.qty;
      totalItems += item.qty;

      cartContent.innerHTML += `
          <div class="cart-item">
            <img src="${item.image}" loading="lazy" />
            <div class="cart-item-info">
              <strong>${item.name}</strong>
    ${
      item.varity
        ? `<small>${item.varity.type || ""} ${item.varity.color || ""}</small>`
        : ""
    }
    ${(item.promotionData?.defaultSelected || [])
      .filter((d) => d.select)
      .map(
        (d) =>
          `<small>${d.productName || ""}: ${d.select.type || ""} ${
            d.select.color || ""
          }</small>`
      )
      .join("")}
    ${
      item.engraved
        ? `<small>Con grabado${
            item.engravingPrice
              ? ` (+$${item.engravingPrice.toLocaleString("es-AR")})`
              : ""
          }</small>`
        : ""
    }
              <p>$${unitPrice.toLocaleString("es-AR")}</p>

              <div class="qty-controls">
                <button onclick="changeQty('${item.cartKey}', -1)">-</button>
                <span>${item.qty}</span>
                <button onclick="changeQty('${item.cartKey}', 1)">+</button>
              </div>

              <span class="delete-item" onclick="removeItem('${
                item.cartKey
              }')">Borrar</span>
            </div>
          </div>
        `;
    });

    cartSubtotal.textContent = `$${subtotal.toLocaleString("es-AR")}`;

    const total = subtotal;

    cartTotalBottom.textContent = `$${total.toLocaleString("es-AR")}`;
    if (cartCount) {
      cartCount.textContent = totalItems;
    }
  }

  window._addToCartInternal = async function (product) {
    const cantidadSolicitada = Number(product.qty) || 1;

    // Verificar que el producto tenga información de stock
    if (!Array.isArray(product.stock)) {
      alert(
        "No pudimos verificar el stock de este producto. Actualizá la página e intentá nuevamente."
      );
      return;
    }

    const stockDisponible = obtenerStockTotal(product.stock);

    if (stockDisponible <= 0) {
      mostrarAlertaStock("Este producto no tiene stock disponible.");
      return;
    }

    // Identificar el producto y su variedad
    const promotionKey = (product.promotionData?.defaultSelected || [])
      .map(
        (d) => `${d.productId}:${d.select?.type || ""}:${d.select?.color || ""}`
      )
      .join("|");

    const cartKey = `${product.id}-${product.varity?.type || ""}-${
      product.varity?.color || ""
    }${promotionKey ? `-${promotionKey}` : ""}${
      product.engraved ? "-grabado" : ""
    }`;

    const existing = cart.find((p) => p.cartKey === cartKey);

    // Si el producto ya existe en el carrito
    if (existing) {
      if (existing.qty + cantidadSolicitada > stockDisponible) {
        alert(
          `Solo hay ${stockDisponible} unidades disponibles. Ya tenés ${existing.qty} en el carrito.`
        );
        return;
      }

      existing.qty += cantidadSolicitada;
      existing.stock = product.stock;
    } else {
      if (cantidadSolicitada > stockDisponible) {
        alert(`Solo hay ${stockDisponible} unidades disponibles.`);
        return;
      }

      cart.push({
        cartKey,
        id: product.id,
        name: product.name,
        price: product.price,
        discountedPrice: product.discountedPrice,
        cardPrice: product.cardPrice,
        image: product.image,
        varity: product.varity || null,
        stock: product.stock,
        engraved: product.engraved || false,
        engravingPrice: product.engravingPrice || 0,
        qty: cantidadSolicitada,
        promotion: product.promotion || false,
        promotionData: product.promotionData || null,
      });
    }

    await ensureBackendCart();

    touchBackendCart();
    saveCart();

    window.MPTrack?.addToCart(
      cart.find((p) => p.cartKey === cartKey),
      cantidadSolicitada
    );

    cartPanel.classList.add("active");
    cartOverlay.classList.add("active");
  };

  window.addToCart = function (product) {
    // si el carrito todavía no está listo, esperar
    if (!window._addToCartInternal) {
      setTimeout(() => window.addToCart(product), 100);
      return;
    }

    window._addToCartInternal(product);
  };

  window.changeQty = function (cartKey, amount) {
    const item = cart.find((p) => p.cartKey === cartKey);

    if (!item) return;

    if (amount > 0) {
      if (!Array.isArray(item.stock)) {
        alert("No se pudo verificar el stock de este producto.");
        return;
      }

      const stockDisponible = obtenerStockTotal(item.stock);

      if (item.qty + amount > stockDisponible) {
        alert(
          `Solo hay ${stockDisponible} unidades disponibles. Ya tenés ${item.qty} en el carrito.`
        );
        return;
      }
    }

    item.qty += amount;

    if (item.qty <= 0) {
      cart = cart.filter((p) => p.cartKey !== cartKey);
    }

    touchBackendCart();
    saveCart();

    if (amount > 0) {
      window.MPTrack?.addToCart(item, amount);
    } else {
      window.MPTrack?.removeFromCart(item, Math.abs(amount));
    }
  };

  window.removeItem = function (cartKey) {
    const removed = cart.find((p) => p.cartKey === cartKey);

    cart = cart.filter((p) => p.cartKey !== cartKey);

    touchBackendCart();
    saveCart();

    if (removed) {
      window.MPTrack?.removeFromCart(removed, removed.qty);
    }
  };

  const checkoutBtn = document.querySelector(".checkout-btn");

  checkoutBtn.addEventListener("click", () => {
    if (cart.length === 0) {
      alert("El carrito está vacío.");
      return;
    }

    window.location.href = "checkout.html";
  });

  // Inicial
  renderCart();
});
