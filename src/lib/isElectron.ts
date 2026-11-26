export function isElectron() {
  return (
    window.location.protocol === "simulator:" ||
    (import.meta.env.DEV && new URLSearchParams(window.location.search).get("electron") === "1")
  );
}
