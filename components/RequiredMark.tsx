// Asterisco visibile dei campi obbligatori. Nascosto agli screen reader, che
// leggono già "obbligatorio" dall'attributo aria-required del campo.
export default function RequiredMark() {
  return (
    <span aria-hidden="true" className="campo-obbligatorio text-red-700 dark:text-red-500"> *</span>
  );
}
