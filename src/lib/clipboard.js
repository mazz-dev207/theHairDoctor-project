export async function copyText(value) {
  try {
    await navigator.clipboard.writeText(value);
    return;
  } catch {
    // Older browsers can copy from a focused text field.
  }

  const previousFocus = document.activeElement;
  const field = document.createElement("textarea");
  field.value = value;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.append(field);
  field.select();

  try {
    if (!document.execCommand("copy"))
      throw new Error("Textul nu a putut fi copiat.");
  } finally {
    field.remove();
    previousFocus?.focus();
  }
}
