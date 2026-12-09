(() => {
  "use strict";

  // ==========================================
  // CONFIGURACIÓN
  // ==========================================

  // MODO DEMOSTRACIÓN:
  // true  = resultado simulado para probar el frontend.
  // false = solicitar el resultado al backend.
  const DEMO_MODE = false;

  const SCRATCH_THRESHOLD = 45;
  const STORAGE_PREFIX = "mates_parana_raspadita_";

  const CONFIGURATION_URL =
    "https://matesparana-backend-production.up.railway.app/configuration/Coupon";

  const CREATE_COUPON_URL =
    "https://matesparana-backend-production.up.railway.app/orders/coupons";

  let discountPercentage = 0;

  // ==========================================
  // ELEMENTOS
  // ==========================================

  let overlay;
  let canvas;
  let card;
  let ctx;
  let title;
  let description;
  let coupon;
  let instructions;

  let isDrawing = false;
  let hasFinished = false;
  let participation = null;
  let requestInProgress = false;

  async function loadDiscountConfiguration() {
    try {
      const response = await fetch(CONFIGURATION_URL);

      if (!response.ok) {
        throw new Error("No se pudo obtener la configuración del cupón.");
      }

      const configuration = await response.json();

      discountPercentage = Number(configuration.value);

      if (!Number.isFinite(discountPercentage) || discountPercentage <= 0) {
        throw new Error("El porcentaje de descuento recibido no es válido.");
      }

      console.log("Descuento configurado:", discountPercentage + "%");

      return true;
    } catch (error) {
      console.error("Error obteniendo el descuento:", error);
      return false;
    }
  }

  function generateCouponCode() {
    const characters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const randomValues = crypto.getRandomValues(new Uint8Array(8));

    const code = Array.from(randomValues)
      .map((value) => characters[value % characters.length])
      .join("");

    return `MP-${code}`;
  }

  // ==========================================
  // FECHA Y ALMACENAMIENTO
  // ==========================================

  function getTodayKey() {
    const now = new Date();

    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");

    return `${STORAGE_PREFIX}${year}-${month}-${day}`;
  }

  function getSavedParticipation() {
    try {
      const saved = localStorage.getItem(getTodayKey());
      return saved ? JSON.parse(saved) : null;
    } catch (error) {
      console.error("No se pudo recuperar la participación:", error);
      return null;
    }
  }

  function saveParticipation(result) {
    participation = {
      won: Boolean(result.won),
      couponCode: result.couponCode || null,
      date: new Date().toISOString(),
    };

    localStorage.setItem(getTodayKey(), JSON.stringify(participation));
  }

  // ==========================================
  // CONEXIÓN CON EL BACKEND
  // ==========================================

  async function requestParticipation() {
    // Probabilidad de ganar: 100%.
    const won = true;

    if (!won) {
      return {
        won: false,
        couponCode: null,
      };
    }

    // Obtener el porcentaje configurado en el backend.
    const configResponse = await fetch(CONFIGURATION_URL);

    if (!configResponse.ok) {
      throw new Error("No se pudo obtener el porcentaje de descuento.");
    }

    const configuration = await configResponse.json();
    const discount = Number(configuration.value);

    if (!Number.isFinite(discount) || discount <= 0) {
      throw new Error("El porcentaje de descuento no es válido.");
    }

    // Generar un código nuevo.
    const couponCode = generateCouponCode();

    // Crear el cupón.
    const couponBody = {
      name: couponCode,
      amount: {
        lessThan: 0,
        moreThan: 80000,
      },
      applyTo: {
        shop: "all",
      },
      isActive: true,
      limit: {
        combineWithOtherPromotions: false,
        coupon: {
          quantity: 1,
          use: "limited",
        },
        date: {
          use: "unlimited",
        },
        user: {
          use: "unlimited",
        },
      },
      type: {
        type: "percentage",
        value: discount,
        includeShipping: false,
      },
    };

    const createResponse = await fetch(CREATE_COUPON_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(couponBody),
    });

    if (!createResponse.ok) {
      const error = await createResponse.text();
      console.error("Error creando el cupón:", error);

      throw new Error("No se pudo crear el cupón ganador.");
    }

    return {
      won: true,
      couponCode,
    };
  }

  async function ensureParticipation() {
    if (participation) return participation;
    if (requestInProgress) return null;

    requestInProgress = true;
    instructions.textContent = "Preparando tu sorpresa...";

    try {
      const result = await requestParticipation();

      saveParticipation(result);
      updatePrizeDisplay();

      return participation;
    } catch (error) {
      console.error("Error en la raspadita:", error);
      instructions.textContent =
        "No pudimos iniciar el juego. Intentá nuevamente.";
      return null;
    } finally {
      requestInProgress = false;
    }
  }

  // ==========================================
  // RESULTADO VISUAL
  // ==========================================

  function updatePrizeDisplay() {
    if (!participation) return;

    const minimumPurchase = document.getElementById("scratchMinimum");

    if (participation.won) {
      title.textContent = "¡GANASTE!";
      description.textContent =
        "¡Felicitaciones! Ganaste un descuento especial.";

      coupon.textContent = participation.couponCode || "Premio obtenido";

      minimumPurchase.style.display = "block";
    } else {
      title.textContent = "¡CASI!";
      description.textContent = "Gracias por participar. ¡Te esperamos mañana!";

      coupon.textContent = "Volvé mañana";

      minimumPurchase.style.display = "none";
    }
  }
  // ==========================================
  // CAPA RASPABLE
  // ==========================================

  function resizeCanvas() {
    const rect = card.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;

    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const gradient = ctx.createLinearGradient(0, 0, rect.width, rect.height);

    gradient.addColorStop(0, "#d1d0c8");
    gradient.addColorStop(0.5, "#eeeeea");
    gradient.addColorStop(1, "#b9b9b1");

    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, rect.width, rect.height);

    ctx.fillStyle = "#62665e";
    ctx.textAlign = "center";
    ctx.font = "bold 14px Arial";

    ctx.fillText("RASPA Y DESCUBRÍ", rect.width / 2, rect.height / 2 - 5);

    ctx.font = "25px Arial";
    ctx.fillText("✦", rect.width / 2, rect.height / 2 + 32);

    ctx.globalCompositeOperation = "destination-out";
  }

  function getPosition(event) {
    const rect = canvas.getBoundingClientRect();

    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  }

  function scratch(event) {
    if (!isDrawing || hasFinished || !participation) return;

    const position = getPosition(event);

    ctx.beginPath();
    ctx.arc(position.x, position.y, 21, 0, Math.PI * 2);
    ctx.fill();
  }

  function checkProgress() {
    if (hasFinished) return;

    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);

    let transparent = 0;
    let total = 0;

    // Muestreo de píxeles para calcular el área raspada.
    for (let y = 0; y < canvas.height; y += 12) {
      for (let x = 0; x < canvas.width; x += 12) {
        const index = (y * canvas.width + x) * 4;
        total++;

        if (image.data[index + 3] < 128) {
          transparent++;
        }
      }
    }

    const percentage = (transparent / total) * 100;

    if (percentage >= SCRATCH_THRESHOLD) {
      revealPrize();
    }
  }

  function revealPrize() {
    if (hasFinished) return;

    hasFinished = true;
    isDrawing = false;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    canvas.style.pointerEvents = "none";

    instructions.textContent = participation?.won
      ? "🎉 ¡Felicitaciones! Descubriste tu premio."
      : "¡Gracias por participar! Volvé mañana.";
  }

  // ==========================================
  // POPUP
  // ==========================================

  function openPopup() {
    const saved = getSavedParticipation();

    if (saved) {
      participation = saved;
      updatePrizeDisplay();

      resizeCanvas();
      revealPrize();

      instructions.textContent = "Ya participaste hoy. ¡Gracias por jugar!";
    } else {
      participation = null;
      hasFinished = false;

      canvas.style.pointerEvents = "auto";
      resizeCanvas();

      instructions.textContent = "✨ Pasá el dedo o el mouse para raspar";
    }

    overlay.classList.add("active");
  }

  function closePopup() {
    overlay.classList.remove("active");
  }

  // ==========================================
  // INICIALIZACIÓN
  // ==========================================

  function createPopup() {
    const html = `
      <div class="scratch-overlay" id="scratchPopup">
        <div class="scratch-popup" role="dialog"
             aria-modal="true" aria-labelledby="scratchTitle">

          <button class="scratch-close" id="scratchClose"
                  type="button" aria-label="Cerrar">×</button>

          <div class="scratch-brand">MATES PARANÁ</div>

          <h2 id="scratchTitle">¡Tenemos una sorpresa!</h2>

          <p class="scratch-subtitle">
            Raspa la tarjeta y descubrí si ganaste
            un descuento especial.
          </p>

          <div class="scratch-card" id="scratchCard">
            <div class="scratch-prize">
              <span class="scratch-prize-label">MATES PARANÁ</span>
              <h3 id="scratchResultTitle">¡TU SORPRESA!</h3>
              <p class="scratch-prize-description"
                 id="scratchResultDescription">
                Descubrí qué tenemos preparado para vos.
              </p>
              <div class="scratch-coupon" id="scratchCoupon">
              ¡Mucha suerte!
              </div>

              <p class="scratch-minimum" id="scratchMinimum" style="display: none;">
                Válido para compras mayores a $80.000
              </p>
             
            </div>

            <canvas id="scratchCanvas"></canvas>
          </div>

          <p class="scratch-instructions" id="scratchInstructions">
            ✨ Pasá el dedo o el mouse para raspar
          </p>

          <p class="scratch-footer">
            Una sorpresa especial para vos.
          </p>
        </div>
      </div>
    `;

    document.body.insertAdjacentHTML("beforeend", html);

    overlay = document.getElementById("scratchPopup");
    canvas = document.getElementById("scratchCanvas");
    card = document.getElementById("scratchCard");
    ctx = canvas.getContext("2d");

    title = document.getElementById("scratchResultTitle");
    description = document.getElementById("scratchResultDescription");
    coupon = document.getElementById("scratchCoupon");
    instructions = document.getElementById("scratchInstructions");

    // ==========================================
    // EVENTOS DE RASPADO
    // ==========================================

    canvas.addEventListener("pointerdown", async (event) => {
      if (hasFinished || requestInProgress || isDrawing) return;

      canvas.setPointerCapture(event.pointerId);
      isDrawing = true;

      const result = await ensureParticipation();

      if (!result || hasFinished) {
        isDrawing = false;
        return;
      }

      scratch(event);
    });

    canvas.addEventListener("pointermove", scratch);

    function stopScratch() {
      if (!isDrawing) return;

      isDrawing = false;
      checkProgress();
    }

    canvas.addEventListener("pointerup", stopScratch);
    canvas.addEventListener("pointercancel", stopScratch);

    document
      .getElementById("scratchClose")
      .addEventListener("click", closePopup);

    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) closePopup();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closePopup();
    });

    window.addEventListener("resize", () => {
      if (overlay.classList.contains("active") && !hasFinished) {
        resizeCanvas();
      }
    });

    // Mostrar automáticamente al ingresar.
    // Mostrar únicamente si todavía no participó hoy.
    setTimeout(() => {
      const saved = getSavedParticipation();

      if (!saved) {
        openPopup();
      }
    }, 900);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", createPopup);
  } else {
    createPopup();
  }
})();
