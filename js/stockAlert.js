let stockAlertTimeout;

export function mostrarAlertaStock(mensaje, titulo = "Sin stock disponible") {
  const alert = document.getElementById("stockAlert");
  const alertTitle = document.getElementById("stockAlertTitle");
  const alertMessage = document.getElementById("stockAlertMessage");
  const closeButton = alert?.querySelector(".stock-alert-close");

  if (!alert) return;

  alertTitle.textContent = titulo;
  alertMessage.textContent = mensaje;

  alert.classList.add("show");

  clearTimeout(stockAlertTimeout);

  stockAlertTimeout = setTimeout(() => {
    alert.classList.remove("show");
  }, 4000);

  closeButton.onclick = () => {
    clearTimeout(stockAlertTimeout);
    alert.classList.remove("show");
  };
}
