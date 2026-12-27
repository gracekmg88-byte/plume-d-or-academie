import "@testing-library/jest-dom";
import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";

// isolate: false (vitest.config.ts) : les fichiers de test partagent le même DOM. Sans ce
// nettoyage, l'affichage d'un test restait visible dans le suivant (échecs selon l'ordre).
afterEach(() => cleanup());

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});

// Les fichiers de test partagent un seul processus (isolate: false) : sans cela, un composant déjà chargé
// garderait la fausse base de données du fichier précédent, et le résultat dépendrait de l'ordre.
vi.resetModules();
