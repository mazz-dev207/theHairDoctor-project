import { useEffect, useRef, useState } from "react";
import { Download, Share, X } from "lucide-react";

const isAdminPath = () =>
  location.pathname === "/admin" || location.pathname.startsWith("/admin/");

// Capture the one-use prompt bound to the route where the browser issued it.
let installPrompt;
let installPromptAdmin = false;
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
  installPromptAdmin = isAdminPath();
});

const standalone = window.matchMedia("(display-mode: standalone)");
const inApp = () => standalone.matches || navigator.standalone === true;

function InstallSteps() {
  const { userAgent, maxTouchPoints } = navigator;
  const appleMobile =
    /iPhone|iPad|iPod/.test(userAgent) ||
    (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  if (appleMobile) {
    return (
      <ol>
        <li>
          Deschide această pagină în <strong>Safari</strong>.
        </li>
        <li>
          Apasă <Share size={15} aria-hidden="true" />{" "}
          <strong>Partajați</strong>.
        </li>
        <li>
          Alege <strong>Adăugați la ecranul principal</strong>, apoi{" "}
          <strong>Adăugați</strong>.
        </li>
      </ol>
    );
  }
  if (/Android/.test(userAgent)) {
    return (
      <ol>
        <li>
          Deschide această pagină în <strong>Chrome</strong>.
        </li>
        <li>
          Apasă meniul <strong>⋮</strong> și alege{" "}
          <strong>Adaugă pe ecranul de pornire</strong>.
        </li>
        <li>
          Alege <strong>Instalează</strong> sau creează o comandă rapidă.
        </li>
      </ol>
    );
  }
  if (
    /Macintosh/.test(userAgent) &&
    /Safari/.test(userAgent) &&
    !/Chrome/.test(userAgent)
  ) {
    return (
      <p>
        În Safari, deschide meniul <strong>Fișier</strong> și alege{" "}
        <strong>Adaugă în Dock</strong>.
      </p>
    );
  }
  return (
    <ol>
      <li>
        Deschide această pagină în <strong>Chrome</strong> sau{" "}
        <strong>Edge</strong>.
      </li>
      <li>
        Apasă pictograma de instalare din bara de adrese sau caută opțiunea de
        instalare în meniul browserului.
      </li>
      <li>
        Confirmă cu <strong>Instalează</strong>.
      </li>
    </ol>
  );
}

export default function InstallApp({ admin = false }) {
  const [installed, setInstalled] = useState(inApp);
  const [pending, setPending] = useState(false);
  const dialog = useRef(null);

  useEffect(() => {
    function installedNow() {
      installPrompt = null;
      setInstalled(true);
    }
    window.addEventListener("appinstalled", installedNow);
    standalone.addEventListener?.("change", installedNow);
    return () => {
      window.removeEventListener("appinstalled", installedNow);
      standalone.removeEventListener?.("change", installedNow);
    };
  }, []);

  async function install() {
    const manifestHref = document
      .querySelector('link[rel="manifest"]')
      ?.getAttribute("href");
    const expectedManifest = admin
      ? "/admin.webmanifest"
      : "/manifest.webmanifest";
    if (
      !installPrompt ||
      installPromptAdmin !== Boolean(admin) ||
      (manifestHref && manifestHref !== expectedManifest)
    ) {
      dialog.current.showModal();
      return;
    }
    const prompt = installPrompt;
    installPrompt = null;
    setPending(true);
    try {
      await prompt.prompt();
      const { outcome } = await prompt.userChoice;
      if (outcome === "accepted") setInstalled(true);
    } catch {
      dialog.current?.showModal();
    } finally {
      setPending(false);
    }
  }

  if (installed || !window.isSecureContext) return null;
  return (
    <>
      <button
        type="button"
        className={
          admin ? "install-app button button-secondary" : "install-app"
        }
        onClick={install}
        disabled={pending}
        aria-haspopup="dialog"
        aria-label="Instalează aplicația"
        title="Instalează aplicația"
        data-testid={admin ? "install-admin" : "install-client"}
      >
        <Download size={16} aria-hidden="true" />
        <span>
          Instalează<span className="install-suffix"> aplicația</span>
        </span>
      </button>
      <dialog
        ref={dialog}
        className="install-dialog"
        aria-labelledby="install-title"
        data-testid="install-dialog"
      >
        <div className="install-heading">
          <img
            width="44"
            height="44"
            alt=""
            loading="lazy"
            src={admin ? "/pwa/admin-180.png" : "/pwa/client-180.png"}
          />
          <h2 id="install-title">
            {admin ? "Panou Frizer" : "The HairDoctor"}
          </h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Închide"
            data-testid="install-close"
            onClick={() => dialog.current.close()}
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>
        <p>
          {admin
            ? "Deschide agenda direct de pe ecranul principal. Accesul rămâne protejat prin parolă sau PIN."
            : "Adaugă aplicația pe dispozitiv pentru a ajunge direct la programări, fără cont."}
        </p>
        <InstallSteps />
      </dialog>
    </>
  );
}
