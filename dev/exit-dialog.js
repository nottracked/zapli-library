function installExitDialog(appName) {
  // The page stays open unless the person presses Exit in this dialog.
  let asking = false;
  window.confirmToolExit = async (locale) => {
    if (asking || document.hidden) return false;
    const lang = (locale || document.documentElement.lang || "en").toLowerCase().split("-")[0];
    const [question, stay, leave] = lang === "cs"
      ? [`Ukončit ${appName}?`, "Zůstat", "Ukončit"]
      : lang === "sk"
        ? [`Ukončiť ${appName}?`, "Zostať", "Ukončiť"]
        : [`Exit ${appName}?`, "Stay", "Exit"];
    const box = document.createElement("dialog");
    box.id = "zapli-exit-confirm";
    box.lang = lang;
    box.setAttribute("aria-labelledby", "zapli-exit-title");
    const style = document.createElement("style");
    style.textContent = `
        #zapli-exit-confirm[open] {
          all: revert; position: fixed; inset: 0; margin: auto; box-sizing: border-box;
          display: block; width: min(22rem, 92vw); max-height: 90vh; overflow: auto;
          padding: 22px; background: #fff; color: #17213a; border: 0; border-radius: 22px;
          box-shadow: 0 16px 54px #07102844; font: 1rem/1.35 system-ui, sans-serif;
        }
        #zapli-exit-confirm::backdrop { background: rgba(8, 15, 32, .55); }
        #zapli-exit-confirm h2 {
          all: unset; display: block; font-size: 1.24em; font-weight: 700;
          text-align: center; overflow-wrap: anywhere; margin-bottom: 20px;
        }
        #zapli-exit-confirm div { all: unset; display: flex; flex-wrap: wrap; gap: 10px; }
        #zapli-exit-confirm button {
          all: unset; display: block; flex: 1 1 5em; padding: 4px 12px; min-height: 44px;
          text-align: center; overflow-wrap: anywhere; border-radius: 14px; cursor: pointer;
          font-weight: 650; color: #203458; background: #e9eef8;
        }
        #zapli-exit-confirm button[data-leave] { background: #3156bc; color: white; }
        #zapli-exit-confirm button:focus-visible { outline: 3px solid #7998ef; outline-offset: 2px; }
        #zapli-exit-confirm button:active { opacity: .8; }
        @media (prefers-color-scheme: dark) {
          #zapli-exit-confirm[open] { background: #20283a; color: #f7f9ff; }
          #zapli-exit-confirm button { background: #36435b; color: #fff; }
          #zapli-exit-confirm button[data-leave] { background: #b7caff; color: #132854; }
        }
    `;
    const heading = document.createElement("h2");
    heading.id = "zapli-exit-title";
    heading.textContent = question;
    const actions = document.createElement("div");
    const cancel = document.createElement("button");
    const confirm = document.createElement("button");
    cancel.type = confirm.type = "button";
    cancel.setAttribute("data-stay", "");
    cancel.setAttribute("autofocus", "");
    confirm.setAttribute("data-leave", "");
    cancel.textContent = stay;
    confirm.textContent = leave;
    actions.append(cancel, confirm);
    box.append(style, heading, actions);
    if (typeof box.showModal !== "function") return window.confirm(question);
    asking = true;
    return new Promise((resolve) => {
      let done = false;
      function finish(leave) {
        if (done) return;
        done = true;
        window.removeEventListener("pagehide", dismiss);
        document.removeEventListener("visibilitychange", dismiss);
        if (box.open) box.close();
        box.remove();
        asking = false;
        resolve(leave);
      }
      const dismiss = () => finish(false);
      cancel.addEventListener("click", dismiss);
      confirm.addEventListener("click", () => finish(!document.hidden));
      box.addEventListener("cancel", (event) => {
        event.preventDefault();
        dismiss();
      });
      box.addEventListener("close", dismiss);
      box.addEventListener("keydown", (event) => event.stopPropagation());
      window.addEventListener("pagehide", dismiss);
      document.addEventListener("visibilitychange", dismiss);
      document.body.append(box);
      try {
        box.showModal();
      } catch {
        dismiss();
      }
    });
  };
}
