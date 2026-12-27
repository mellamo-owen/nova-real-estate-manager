import { createAuthClient } from "https://esm.sh/@neon/neon-js@latest/auth";

const AUTH_URL = "https://ep-broad-band-bl7wt6tk.neonauth.c-17.us-east-1.aws.neon.tech/neondb/auth";
const auth = createAuthClient(AUTH_URL);

const gate = document.getElementById("authGate");
const signInForm = document.getElementById("signInForm");
const registerForm = document.getElementById("registerForm");
const signInButton = document.getElementById("signInButton");
const registerButton = document.getElementById("registerButton");
const message = document.getElementById("authMessage");
const accountStatus = document.getElementById("accountStatus");
const accountType = document.getElementById("accountType");
const landlordFields = document.getElementById("landlordFields");

function showMessage(text, success = false) {
  message.textContent = text;
  message.classList.toggle("success", success);
}

function showStatus(title, detail, showSignOut = true) {
  signInForm.hidden = true;
  registerForm.hidden = true;
  document.querySelector(".auth-switch").hidden = true;
  accountStatus.hidden = false;
  accountStatus.innerHTML = "";
  const heading = document.createElement("h2");
  heading.textContent = title;
  const paragraph = document.createElement("p");
  paragraph.textContent = detail;
  accountStatus.append(heading, paragraph);
  if (showSignOut) {
    const exit = document.createElement("button");
    exit.type = "button";
    exit.textContent = "Sign out";
    exit.addEventListener("click", async () => {
      await auth.signOut();
      accountStatus.hidden = true;
      document.querySelector(".auth-switch").hidden = false;
      signInForm.hidden = false;
      showMessage("You have signed out.", true);
    });
    accountStatus.append(exit);
  }
}

async function registerProfile(token, details) {
  const response = await fetch("/api/register", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(details)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Registration could not be completed.");
  sessionStorage.removeItem("novaPendingRegistration");
  return result;
}

async function routeUser(user) {
  if (user.role === "landlord" && user.applicationStatus === "pending") {
    showStatus("Application received", "Your landlord application is pending review. Nova's platform administrator will review your details and contact you using the phone number you submitted. The target review time is within 24 hours. Your landlord workspace remains locked until approval.");
    return;
  }
  if (user.role === "landlord" && user.applicationStatus === "rejected") {
    showStatus("Application not approved", "Your landlord application was not approved. Please contact Nova support if you need clarification.");
    return;
  }
  if (user.role === "platform_admin") {
    showStatus("Super Admin account verified", "Your administrator identity is verified. The Super Admin review workspace is being completed; the landlord dashboard is intentionally not opened for administrator accounts.");
    return;
  }
  if (user.role === "regular_user") {
    showStatus("Your Nova account is ready", "Your account is registered for browsing rental vacancies and sending enquiries. The public rental-search area is being completed; the landlord management workspace is not available to regular-user accounts.");
    return;
  }
  if (user.role === "landlord" && user.applicationStatus === "approved") {
    document.body.classList.remove("auth-locked");
    gate.hidden = true;
    const name = user.fullName || user.email || "Nova account";
    document.querySelectorAll(".workspace b, .user b").forEach((node) => node.textContent = name);
    document.querySelectorAll(".workspace small, .user small").forEach((node) => node.textContent = "Approved landlord");
    return;
  }
  showStatus("Account status unavailable", "Your Nova account profile needs attention. Please contact the platform administrator.");
}

async function validateSession() {
  const sessionResult = await auth.getSession();
  const token = sessionResult?.data?.session?.token;
  if (!token) return false;

  let response = await fetch("/api/me", {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (response.status === 403) {
    const pending = sessionStorage.getItem("novaPendingRegistration");
    if (pending) {
      await registerProfile(token, JSON.parse(pending));
      response = await fetch("/api/me", {
        headers: { Authorization: `Bearer ${token}` }
      });
    }
  }

  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 403 && result.code === "email_not_verified") {
      showMessage("Please verify your email address before continuing.");
      return false;
    }
    if (response.status === 403 && result.code === "profile_not_provisioned") {
      showMessage("Sign-up is not complete on this account. If you recently registered, use the same browser session after verifying your email.");
      return false;
    }
    throw new Error(result.error || "We could not verify your Nova account.");
  }

  await routeUser(result.user);
  return true;
}

document.getElementById("showRegister").addEventListener("click", () => {
  signInForm.hidden = true;
  registerForm.hidden = false;
  accountStatus.hidden = true;
  showMessage("");
});

document.getElementById("backToSignIn").addEventListener("click", () => {
  registerForm.hidden = true;
  signInForm.hidden = false;
  showMessage("");
});

accountType.addEventListener("change", () => {
  landlordFields.hidden = accountType.value !== "landlord";
});

registerForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const details = {
    fullName: document.getElementById("registerName").value.trim(),
    accountType: accountType.value,
    phone: document.getElementById("registerPhone").value.trim(),
    location: document.getElementById("registerLocation").value.trim(),
    propertyPortfolio: document.getElementById("registerPortfolio").value.trim()
  };
  const email = document.getElementById("registerEmail").value.trim();
  const password = document.getElementById("registerPassword").value;
  if (details.accountType === "landlord" && (!details.phone || !details.location)) {
    showMessage("Landlord registration requires a phone number and property location.");
    return;
  }

  registerButton.disabled = true;
  registerButton.textContent = "Creating account…";
  showMessage("");
  try {
    sessionStorage.setItem("novaPendingRegistration", JSON.stringify(details));
    const signup = await auth.signUp.email({
      name: details.fullName,
      email,
      password
    });
    const signupError = signup?.error;
    if (signupError) throw new Error(signupError.message || "Could not create your account.");

    const sessionResult = await auth.getSession();
    const token = sessionResult?.data?.session?.token;
    if (!token) {
      showMessage("Account created. Check your email and complete verification, then return to this tab and sign in to finish registration.", true);
      registerForm.hidden = true;
      signInForm.hidden = false;
      return;
    }
    await registerProfile(token, details);
    await validateSession();
  } catch (error) {
    showMessage(error?.message || "Registration failed. Please try again.");
  } finally {
    registerButton.disabled = false;
    registerButton.innerHTML = 'Create account <span aria-hidden="true">→</span>';
  }
});

signInForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = document.getElementById("authEmail").value.trim();
  const password = document.getElementById("authPassword").value;
  if (!email || !password) return;

  signInButton.disabled = true;
  signInButton.textContent = "Signing in…";
  showMessage("");
  try {
    const result = await auth.signIn.email({ email, password });
    if (result?.error) throw new Error(result.error.message || "Sign-in failed.");
    const accepted = await validateSession();
    if (!accepted && !message.textContent) showMessage("Your session could not be verified. Please try again.");
  } catch (error) {
    showMessage(error?.message || "Sign-in failed. Check your details and try again.");
  } finally {
    signInButton.disabled = false;
    signInButton.innerHTML = 'Sign in <span aria-hidden="true">→</span>';
  }
});

document.body.classList.add("auth-locked");
gate.hidden = false;
validateSession().catch((error) => showMessage(error?.message || "Secure sign-in is temporarily unavailable."));
