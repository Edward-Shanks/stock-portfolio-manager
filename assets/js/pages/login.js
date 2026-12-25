(function () {
  const form = document.getElementById("login-form");
  const emailEl = document.getElementById("email");
  const passEl = document.getElementById("password");
  const btn = document.getElementById("submit-btn");

  // Make password optional for PIN-less local profiles
  if (passEl) {
    passEl.removeAttribute("required");
    passEl.placeholder = "Optional local PIN (leave blank if none)";
  }

  // Show local profile quick-select pills below form
  (async function renderLocalProfiles() {
    try {
      const users = await window.SWAuth.listUsers();
      if (!users.length) return;
      const box = document.createElement("div");
      box.className = "card";
      box.style.marginTop = "4px";
      box.innerHTML = `
        <div class="card-body flex flex-col gap-2">
          <p class="text-xs font-semibold text-muted">LOCAL BROWSER PROFILES (No server auth — stored in IndexedDB)</p>
          <div class="flex flex-wrap gap-2">
            ${users.map((u) => `<button type="button" class="chip" data-email="${window.SWFmt.esc(u.email)}">${window.SWFmt.esc(u.name)} (${window.SWFmt.esc(u.role)})</button>`).join("")}
          </div>
          <p class="text-xs text-muted">Note: Browser storage is device-specific and not encrypted server-side auth. Export YAML/JSON backups regularly.</p>
        </div>
      `;
      form.parentNode.appendChild(box);
      box.querySelectorAll("[data-email]").forEach((b) => {
        b.onclick = () => {
          emailEl.value = b.dataset.email;
          passEl.value = "";
        };
      });
    } catch {
      // ignore
    }
  })();

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    btn.disabled = true;
    btn.textContent = "Opening profile…";
    try {
      const res = await window.SWApi.post("/auth/login", {
        email: emailEl.value.trim(),
        password: passEl.value.trim(),
      });
      window.SWStore.setSession(res.access_token, res.user);
      window.SWStore.toast("Opened local profile: " + res.user.name, "success");
      window.location.href = "../index.html";
    } catch (err) {
      window.SWStore.toast(err.message || "Could not open profile", "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "Sign in";
    }
  });
})();
