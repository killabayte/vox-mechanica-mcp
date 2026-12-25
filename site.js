const languages = document.querySelector(".language");

document.addEventListener("click", event => {
  if (!languages.contains(event.target)) languages.open = false;
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape" && languages.open) {
    languages.open = false;
    languages.querySelector("summary").focus();
  }
});

for (const button of document.querySelectorAll(".copy")) {
  const source = button.closest(".snippet").querySelector("[data-source]");
  const label = button.querySelector("span");
  let reset;
  button.hidden = false;
  button.addEventListener("click", async () => {
    clearTimeout(reset);
    try {
      await navigator.clipboard.writeText(source.textContent);
      label.textContent = button.dataset.copied;
    } catch {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(source);
      selection.removeAllRanges();
      selection.addRange(range);
      label.textContent = button.dataset.manual;
    }
    reset = setTimeout(() => {
      label.textContent = button.dataset.copy;
    }, 3500);
  });
}
