// Landing page — temple selection. Progress is kept per browser (no account).

export const TEMPLES = {
  forest: { name: "Forest Temple", levels: 32 },
  light: { name: "Light Temple", levels: 41 },
  ice: { name: "Ice Temple", levels: 41 },
  crystal: { name: "Crystal Temple", levels: 4 },
};

let onGameStart = null;

export function setGameStartCallback(fn) { onGameStart = fn; }

export function initLanding() {
  document.querySelectorAll(".temple-card").forEach((card) => {
    card.addEventListener("click", () => {
      const temple = card.dataset.temple;
      document.getElementById("screen-select").style.display = "none";
      document.getElementById("screen-game").style.display = "flex";
      document.getElementById("game-title").textContent =
        `${TEMPLES[temple].name} — Arrow Keys: Fireboy | WASD: Watergirl`;
      onGameStart?.(temple);
    });
  });
  document.getElementById("btn-back-menu").addEventListener("click", backToMenu);
  document.getElementById("screen-levels").style.display = "none";
}

export function backToMenu() {
  document.getElementById("screen-game").style.display = "none";
  document.getElementById("screen-select").style.display = "block";
  document.dispatchEvent(new CustomEvent("game:stop"));
}
