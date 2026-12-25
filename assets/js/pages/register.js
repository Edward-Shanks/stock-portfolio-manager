(function () {
  const form = document.getElementById("register-form");
  const btn = document.getElementById("submit-btn");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    btn.disabled = true;
    btn.textContent = "Creating…";
    try {
      const res = await window.SWApi.post("/auth/register", {
        name: document.getElementById("name").value.trim(),
        email: document.getElementById("email").value.trim(),
        password: document.getElementById("password").value.trim(),
      });
      window.SWStore.setSession(res.access_token, res.user);
      window.SWStore.toast("Welcome, " + res.user.name, "success");
      window.location.href = "../index.html";
    } catch (err) {
      window.SWStore.toast(err.message || "Registration failed", "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "Create account";
    }
  });
})();
