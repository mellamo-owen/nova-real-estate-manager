import { createAuthClient } from "https://esm.sh/@neon/neon-js@latest/auth";

const AUTH_URL = "https://ep-broad-band-bl7wt6tk.neonauth.c-17.us-east-1.aws.neon.tech/neondb/auth";
const auth = createAuthClient(AUTH_URL);

const gate = document.getElementById("authGate");
const form = document.getElementById("signInForm");
const button = document.getElementById("signInButton");
const message = document.getElementById("authMessage");

function showMessage(text, success = false) {
  message.textContent = text;
  message.classList.toggle("success", success);
}

function lockWorkspace() {
  document.body.classList.add("auth-locked");
  gate.hidden = false;
}

function unlockWorkspace(user) {
  document.body.classList.remove("auth-locked");
  gate.hidden = true;
  const name = user.fullName || user.email || "Nova account";
  document.querySelectorAll(".workspace b, .user b").forEach((node) => {
    node.textContent = name;
  });
  document.querySelectorAll(".workspace small, .user small").forEach((node) => {
    node.textContent = user.role ? user.role.replaceAll("_", " ") : "Approved account";
  });
}

async function validateSession() {
  const { data } = await auth.getSession();
  const token = data?.session?.token;
  if (!token) return false;

  const response = await fetch("/api/me", {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (response.status === 403) {
    await auth.signOut();
    showMessage("Your sign-in is valid, but a Nova account profile has not yet been assigned. Contact the platform administrator.");
    return false;
  }
  if (!response.ok) throw new Error("We could not verify your Nova account. Please sign in again.");

  const result = await response.json();
  unlockWorkspace(result.user);
  return true;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = document.getElementById("authEmail").value.trim();
  const password = document.getElementById("authPassword").value;
  if (!email || !password) return;

  button.disabled = true;
  button.textContent = "Signing in…";
  showMessage("");

  try {
    await auth.signIn.email({ email, password });
    const accepted = await validateSession();
    if (!accepted && !message.textContent) {
      showMessage("Your session could not be verified. Please try again.");
    }
  } catch (error) {
    showMessage(error?.message || "Sign-in failed. Check your details and try again.");
  } finally {
    button.disabled = false;
    button.innerHTML = 'Sign in <span aria-hidden="true">→</span>';
  }
});

lockWorkspace();
validateSession().catch((error) => {
  showMessage(error?.message || "Secure sign-in is temporarily unavailable.");
});
