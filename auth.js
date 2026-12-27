import { createAuthClient } from "https://esm.sh/@neon/neon-js@latest/auth";

const AUTH_URL = "https://ep-broad-band-bl7wt6tk.neonauth.c-17.us-east-1.aws.neon.tech/neondb/auth";
const auth = createAuthClient(AUTH_URL);
const gate = document.getElementById("authGate");
const signInForm = document.getElementById("signInForm");
const registerForm = document.getElementById("registerForm");
const verifyForm = document.getElementById("verifyForm");
const verificationCode = document.getElementById("verificationCode");
const verifyButton = document.getElementById("verifyButton");
const resendCodeButton = document.getElementById("resendCodeButton");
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

function clearStatus(title, detail) {
  signInForm.hidden = true;
  registerForm.hidden = true;
  verifyForm.hidden = true;
  document.querySelector(".auth-switch").hidden = true;
  accountStatus.hidden = false;
  accountStatus.replaceChildren();
  const heading = document.createElement("h2");
  heading.textContent = title;
  const paragraph = document.createElement("p");
  paragraph.textContent = detail;
  accountStatus.append(heading, paragraph);
}

function addSignOut() {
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

async function getToken() {
  const result = await auth.getSession();
  return result?.data?.session?.token || "";
}

async function registerProfile(token, details) {
  const response = await fetch("/api/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(details)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Registration could not be completed.");
  sessionStorage.removeItem("novaPendingRegistration");
  sessionStorage.removeItem("novaPendingEmail");
  return result;
}

async function loadAdminApplications(token) {
  const response = await fetch("/api/admin-applications", {
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Could not load landlord applications.");
  const intro = document.createElement("p");
  intro.textContent = "Review landlord applications. Applicant phone numbers are visible only in this administrator area.";
  accountStatus.append(intro);
  if (!data.applications?.length) {
    const empty = document.createElement("p");
    empty.textContent = "There are no pending landlord applications.";
    accountStatus.append(empty);
  }
  for (const application of data.applications || []) {
    const card = document.createElement("article");
    card.className = "portal-card";
    const title = document.createElement("h3");
    title.textContent = application.full_name;
    const details = document.createElement("p");
    details.textContent = `${application.email || "No email"} · ${application.phone} · ${application.location}`;
    const portfolio = document.createElement("p");
    portfolio.textContent = application.property_portfolio || "Portfolio details not provided.";
    const messageText = document.createElement("p");
    messageText.textContent = application.message || "";
    const actions = document.createElement("div");
    actions.className = "portal-actions";
    for (const status of ["approved", "rejected"]) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = status === "approved" ? "Approve landlord" : "Reject";
      button.className = status === "approved" ? "portal-approve" : "portal-reject";
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          const review = await fetch("/api/admin-applications", {
            method: "PATCH",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ applicationId: application.id, status })
          });
          const result = await review.json().catch(() => ({}));
          if (!review.ok) throw new Error(result.error || "Review failed.");
          card.remove();
          showMessage(`Application ${status}.`, true);
        } catch (error) {
          showMessage(error.message);
          button.disabled = false;
        }
      });
      actions.append(button);
    }
    card.append(title, details, portfolio, messageText, actions);
    accountStatus.append(card);
  }
}

async function loadVacancies(token) {
  const intro = document.createElement("p");
  intro.textContent = "Search published vacancies by property, estate, address or county. Only currently vacant units are shown.";
  accountStatus.append(intro);
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Search estate, town or property";
  search.className = "portal-search";
  const results = document.createElement("div");
  results.className = "portal-results";
  accountStatus.append(search, results);

  async function render() {
    results.replaceChildren();
    const response = await fetch(`/api/vacancies?q=${encodeURIComponent(search.value.trim())}`);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Could not load vacancies.");
    if (!data.vacancies?.length) {
      const empty = document.createElement("p");
      empty.textContent = "No published vacancies match this search right now.";
      results.append(empty);
      return;
    }
    for (const vacancy of data.vacancies) {
      const card = document.createElement("article");
      card.className = "portal-card";
      const heading = document.createElement("h3");
      heading.textContent = vacancy.headline;
      const location = document.createElement("p");
      location.textContent = `${vacancy.property_name} · ${vacancy.address} · ${vacancy.county || ""} · Unit ${vacancy.unit_number}`;
      const rent = document.createElement("p");
      rent.textContent = `KSh ${Number(vacancy.monthly_rent).toLocaleString("en-KE")} per month`;
      const description = document.createElement("p");
      description.textContent = vacancy.description || "Contact the property caretaker for more information.";
      const form = document.createElement("form");
      form.className = "enquiry-form";
      const name = document.createElement("input");
      name.placeholder = "Your full name";
      name.required = true;
      const phone = document.createElement("input");
      phone.placeholder = "Your phone number";
      phone.type = "tel";
      phone.required = true;
      const note = document.createElement("textarea");
      note.placeholder = "Your enquiry or preferred viewing details";
      note.required = true;
      const submit = document.createElement("button");
      submit.type = "submit";
      submit.textContent = "Send enquiry to caretaker";
      form.append(name, phone, note, submit);
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        submit.disabled = true;
        try {
          const sent = await fetch("/api/enquiries", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ listingId: vacancy.id, fullName: name.value.trim(), phone: phone.value.trim(), message: note.value.trim() })
          });
          const result = await sent.json().catch(() => ({}));
          if (!sent.ok) throw new Error(result.error || "Could not send enquiry.");
          form.replaceChildren(document.createTextNode(result.routedToCaretaker ? "Enquiry sent to the property's caretaker." : "Enquiry received. The property has no active caretaker assignment yet."));
        } catch (error) {
          showMessage(error.message);
          submit.disabled = false;
        }
      });
      card.append(heading, location, rent, description, form);
      results.append(card);
    }
  }
  search.addEventListener("input", () => {
    clearTimeout(search._timer);
    search._timer = setTimeout(() => render().catch((error) => showMessage(error.message)), 250);
  });
  await render();
}

async function routeUser(user, token) {
  if (user.role === "landlord" && user.applicationStatus === "pending") {
    clearStatus("Application received", "Your landlord application is pending review. Nova's platform administrator will review your details and contact you using the phone number you submitted. The target review time is within 24 hours. Your landlord workspace remains locked until approval.");
    addSignOut();
    return;
  }
  if (user.role === "landlord" && user.applicationStatus === "rejected") {
    clearStatus("Application not approved", "Your landlord application was not approved. Please contact Nova support if you need clarification.");
    addSignOut();
    return;
  }
  if (user.role === "platform_admin") {
    clearStatus("Nova Super Admin", "Review landlord applications and manage platform access.");
    try { await loadAdminApplications(token); } catch (error) { showMessage(error.message); }
    addSignOut();
    return;
  }
  if (user.role === "regular_user") {
    clearStatus("Find a rental", "Browse available homes and send an enquiry directly to the responsible caretaker.");
    try { await loadVacancies(token); } catch (error) { showMessage(error.message); }
    addSignOut();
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
  clearStatus("Account status unavailable", "Your Nova account profile needs attention. Please contact the platform administrator.");
  addSignOut();
}

async function validateSession() {
  const token = await getToken();
  if (!token) return false;
  let response = await fetch("/api/me", { headers: { Authorization: `Bearer ${token}` } });
  if (response.status === 403) {
    const pending = sessionStorage.getItem("novaPendingRegistration");
    if (pending) {
      await registerProfile(token, JSON.parse(pending));
      response = await fetch("/api/me", { headers: { Authorization: `Bearer ${token}` } });
    }
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (result.code === "email_not_verified") {
      showMessage("Please verify your email address before continuing.");
      return false;
    }
    if (result.code === "profile_not_provisioned") {
      showMessage("Complete sign-up in the same browser session after verifying your email.");
      return false;
    }
    throw new Error(result.error || "We could not verify your Nova account.");
  }
  await routeUser(result.user, token);
  return true;
}

document.getElementById("showRegister").addEventListener("click", () => {
  signInForm.hidden = true;
  accountStatus.hidden = true;
  if (sessionStorage.getItem("novaPendingEmail")) {
    registerForm.hidden = true;
    verifyForm.hidden = false;
  } else {
    registerForm.hidden = false;
    verifyForm.hidden = true;
  }
  showMessage("");
});
document.getElementById("backToSignIn").addEventListener("click", () => {
  registerForm.hidden = true;
  verifyForm.hidden = true;
  signInForm.hidden = false;
  showMessage("");
});
accountType.addEventListener("change", () => { landlordFields.hidden = accountType.value !== "landlord"; });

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
    const signup = await auth.signUp.email({ name: details.fullName, email, password });
    if (signup?.error) throw new Error(signup.error.message || "Could not create your account.");
    sessionStorage.setItem("novaPendingEmail", email);
    registerForm.hidden = true;
    signInForm.hidden = true;
    verifyForm.hidden = false;
    verificationCode.value = "";
    verificationCode.focus();
    showMessage("Account created. Enter the verification code sent to your email.", true);
  } catch (error) {
    showMessage(error?.message || "Registration failed. Please try again.");
  } finally {
    registerButton.disabled = false;
    registerButton.innerHTML = 'Create account <span aria-hidden="true">→</span>';
  }
});

verifyForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = sessionStorage.getItem("novaPendingEmail");
  const otp = verificationCode.value.trim();
  if (!email) {
    showMessage("Your pending registration was not found. Please sign in or create your account again.");
    return;
  }
  verifyButton.disabled = true;
  verifyButton.textContent = "Verifying…";
  showMessage("");
  try {
    const result = await auth.emailOtp.verifyEmail({ email, otp });
    if (result?.error) throw new Error(result.error.message || "The verification code could not be accepted.");
    const token = await getToken();
    const detailsText = sessionStorage.getItem("novaPendingRegistration");
    if (token && detailsText) {
      await registerProfile(token, JSON.parse(detailsText));
      await validateSession();
    } else {
      verifyForm.hidden = true;
      signInForm.hidden = false;
      showMessage("Email verified successfully. Sign in with your email and password to finish setting up your Nova account.", true);
    }
  } catch (error) {
    showMessage(error?.message || "Email verification failed. Check the code and try again.");
  } finally {
    verifyButton.disabled = false;
    verifyButton.textContent = "Verify email";
  }
});

resendCodeButton.addEventListener("click", async () => {
  const email = sessionStorage.getItem("novaPendingEmail");
  if (!email) {
    showMessage("Your pending registration was not found. Please create your account again.");
    return;
  }
  resendCodeButton.disabled = true;
  try {
    const result = await auth.emailOtp.sendVerificationOtp({ email, type: "email-verification" });
    if (result?.error) throw new Error(result.error.message || "Could not resend the verification code.");
    showMessage("A new verification code has been requested. Check your inbox.", true);
  } catch (error) {
    showMessage(error?.message || "Could not resend the verification code.");
  } finally {
    resendCodeButton.disabled = false;
  }
});

document.getElementById("verificationBackButton").addEventListener("click", () => {
  verifyForm.hidden = true;
  signInForm.hidden = false;
  showMessage("You can return to verification after creating your account.", true);
});

signInForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = document.getElementById("authEmail").value.trim();
  const password = document.getElementById("authPassword").value;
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
if (sessionStorage.getItem("novaPendingEmail")) {
  signInForm.hidden = true;
  registerForm.hidden = true;
  verifyForm.hidden = false;
  showMessage("Continue by entering the verification code sent to your email.", true);
} else {
  validateSession().catch((error) => showMessage(error?.message || "Secure sign-in is temporarily unavailable."));
}
