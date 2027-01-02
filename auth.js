const authModulePromise = import("https://esm.sh/@neon/neon-js@latest/auth");
const authConfigPromise = fetch("/api/auth-config", { cache: "no-store" })
  .then(async response => {
    const config = await response.json().catch(() => ({}));
    if (!response.ok || !config.authUrl) {
      throw new Error(config.error || "Authentication configuration could not be loaded.");
    }
    return config.authUrl;
  })
  .catch(() => "https://ep-flat-art-blehklt9.neonauth.c-17.us-east-1.aws.neon.tech/neondb/auth");
const [{ createAuthClient }, AUTH_URL] = await Promise.all([authModulePromise, authConfigPromise]);
const auth = createAuthClient(AUTH_URL);
const gate = document.getElementById("authGate");
const welcomeScreen = document.getElementById("welcomeScreen");

function hideWelcomeScreen() {
  if (welcomeScreen) welcomeScreen.hidden = true;
  document.body.classList.add("workspace-active");
}
const signInForm = document.getElementById("signInForm");
const registerForm = document.getElementById("registerForm");
const resetPasswordForm = document.getElementById("resetPasswordForm");
const verifyForm = document.getElementById("verifyForm");
const verificationCode = document.getElementById("verificationCode");
const verifyButton = document.getElementById("verifyButton");
const resendCodeButton = document.getElementById("resendCodeButton");
const forgotPasswordButton = document.getElementById("forgotPasswordButton");
const sendResetCodeButton = document.getElementById("sendResetCodeButton");
const resetPasswordButton = document.getElementById("resetPasswordButton");
const signInButton = document.getElementById("signInButton");
const googleSignInButton = document.getElementById("googleSignInButton");
const googleSignInGroup = document.getElementById("googleSignInGroup");
const registerButton = document.getElementById("registerButton");
const message = document.getElementById("authMessage");
const accountStatus = document.getElementById("accountStatus");
const accountType = document.getElementById("accountType");
const inviteParams = new URLSearchParams(window.location.search);
let caretakerInviteToken = inviteParams.get("caretakerInvite") || sessionStorage.getItem("novaCaretakerInviteToken") || "";
let caretakerInviteEmail = inviteParams.get("caretakerEmail") || sessionStorage.getItem("novaCaretakerInviteEmail") || "";
let tenantInviteToken = inviteParams.get("tenantInvite") || sessionStorage.getItem("novaTenantInviteToken") || "";
let tenantInviteEmail = inviteParams.get("tenantEmail") || sessionStorage.getItem("novaTenantInviteEmail") || "";
if (caretakerInviteToken) {
  sessionStorage.setItem("novaCaretakerInviteToken", caretakerInviteToken);
  if (caretakerInviteEmail) sessionStorage.setItem("novaCaretakerInviteEmail", caretakerInviteEmail);
}
if (tenantInviteToken) {
  sessionStorage.setItem("novaTenantInviteToken", tenantInviteToken);
  if (tenantInviteEmail) sessionStorage.setItem("novaTenantInviteEmail", tenantInviteEmail);
}
const invitedLoginEmail = caretakerInviteEmail || tenantInviteEmail;
const authEmailInput = document.getElementById("authEmail");
if (authEmailInput && invitedLoginEmail) {
  authEmailInput.value = invitedLoginEmail;
  authEmailInput.readOnly = true;
}
if (caretakerInviteToken || tenantInviteToken) {
  const invitedType = caretakerInviteToken ? "caretaker" : "tenant";
  const invitedOption = accountType.querySelector('option[value="' + invitedType + '"]');
  if (invitedOption) invitedOption.hidden = false;
  accountType.value = invitedType;
  accountType.disabled = true;
  const emailInput = document.getElementById("registerEmail");
  const invitedEmail = caretakerInviteToken ? caretakerInviteEmail : tenantInviteEmail;
  if (emailInput && invitedEmail) {
    emailInput.value = invitedEmail;
    emailInput.readOnly = true;
  }
}
const landlordFields = document.getElementById("landlordFields");
const profilePhotoField = document.getElementById("profilePhotoField");
const profilePhotoInput = document.getElementById("registerProfilePhoto");
const profilePhotoPreview = document.getElementById("profilePhotoPreview");
const profilePhotoFileName = document.getElementById("profilePhotoFileName");
let pendingProfilePhoto = null;

document.querySelectorAll(".password-toggle").forEach((toggle) => {
  toggle.addEventListener("click", () => {
    const input = document.getElementById(toggle.dataset.passwordTarget);
    if (!input) return;
    const reveal = input.type === "password";
    input.type = reveal ? "text" : "password";
    toggle.setAttribute("aria-label", reveal ? "Hide password" : "Show password");
    toggle.setAttribute("aria-pressed", String(reveal));
    toggle.innerHTML = reveal ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.2A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a16 16 0 0 1-3 3.8M6.2 6.2C3.5 8.1 2 12 2 12s3.6 7 10 7a10 10 0 0 0 4-.8"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>' : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
  });
});

document.getElementById("landlordSignOut")?.addEventListener("click", async () => {
  await auth.signOut();
  sessionStorage.clear();
  window.location.href = window.location.pathname;
});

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

async function loadCaretakerPortal(token, user) {
  const response = await fetch("/api/caretaker-enquiries", {
    headers: { Authorization: "Bearer " + token }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    clearStatus("Caretaker workspace unavailable", data.error || "Nova could not load your assigned properties.");
    addSignOut();
    return;
  }
  const tenantResponse = await fetch("/api/caretaker-tenants", { headers: { Authorization: "Bearer " + token } });
  const tenantData = await tenantResponse.json().catch(() => ({}));
  const financeResponse = await fetch("/api/caretaker-finances", { headers: { Authorization: "Bearer " + token } });
  const financeData = await financeResponse.json().catch(() => ({}));
  if (!financeResponse.ok) {
    clearStatus("Rent records unavailable", financeData.error || "Nova could not load rent and remittance records.");
    addSignOut();
    return;
  }
  if (!tenantResponse.ok) {
    clearStatus("Tenant records unavailable", tenantData.error || "Nova could not load tenant records.");
    addSignOut();
    return;
  }

  const portal = document.getElementById("caretakerPortal");
  const gate = document.getElementById("authGate");
  const regularPortal = document.getElementById("regularPortal");
  const adminPortal = document.getElementById("adminPortal");
  const landlordPortal = document.querySelector(".layout");
  if (gate) gate.hidden = true;
  if (regularPortal) regularPortal.hidden = true;
  if (adminPortal) adminPortal.hidden = true;
  if (landlordPortal) landlordPortal.hidden = true;
  if (portal) portal.hidden = false;
  document.body.classList.remove("auth-locked");

  const name = user.fullName || user.email || "Caretaker";
  document.getElementById("caretakerProfileName").textContent = name;
  document.getElementById("caretakerWelcomeName").textContent = name.split(/\s+/)[0];
  document.getElementById("caretakerProfileEmail").textContent = user.email || "";
  const browseHomesButton = document.getElementById("caretakerBrowseHomes");
  if (browseHomesButton) browseHomesButton.onclick = () => loadVacancies(token, user);

  const propertyHost = document.getElementById("caretakerPropertyCards");
  propertyHost.replaceChildren();
  (data.assignments || []).forEach((property) => {
    const card = document.createElement("article");
    card.className = "caretaker-property-card";
    const mark = document.createElement("div");
    mark.className = "caretaker-property-mark";
    mark.textContent = "⌂";
    const heading = document.createElement("h3");
    heading.textContent = property.name;
    const address = document.createElement("p");
    address.textContent = property.address || "Location not provided";
    card.append(mark, heading, address);
    propertyHost.append(card);
  });
  if (!propertyHost.children.length) {
    const empty = document.createElement("div");
    empty.className = "caretaker-empty";
    empty.textContent = "No active property assignments are linked to your account. Contact the landlord who invited you.";
    propertyHost.append(empty);
  }

  function renderCaretakerTenants(snapshot) {
    const propertySelect = document.getElementById("caretakerTenantProperty");
    const unitSelect = document.getElementById("caretakerTenantUnit");
    const tenantList = document.getElementById("caretakerTenantList");
    const invitationList = document.getElementById("caretakerTenantInvitations");
    propertySelect.replaceChildren();
    (snapshot.properties || []).forEach(property => {
      const option = document.createElement("option");
      option.value = property.id;
      option.textContent = property.name + " — " + property.address;
      propertySelect.append(option);
    });
    function fillUnits() {
      const selectedProperty = propertySelect.value;
      unitSelect.replaceChildren();
      (snapshot.units || []).filter(unit => unit.property_id === selectedProperty).forEach(unit => {
        const option = document.createElement("option");
        option.value = unit.id;
        option.textContent = unit.unit_number + " · KSh " + Number(unit.monthly_rent).toLocaleString("en-KE");
        unitSelect.append(option);
      });
      const selectedUnit = (snapshot.units || []).find(unit => unit.id === unitSelect.value);
      document.getElementById("caretakerTenantRent").value = selectedUnit ? String(Number(selectedUnit.monthly_rent)) : "";
    }
    propertySelect.onchange = fillUnits;
    unitSelect.onchange = () => {
      const selectedUnit = (snapshot.units || []).find(unit => unit.id === unitSelect.value);
      document.getElementById("caretakerTenantRent").value = selectedUnit ? String(Number(selectedUnit.monthly_rent)) : "";
    };
    fillUnits();
    const form = document.getElementById("caretakerTenantForm");
    form.noValidate = true;
    let feedback = document.getElementById("tenantInvitationFeedback");
    if (!feedback) {
      feedback = document.createElement("p");
      feedback.id = "tenantInvitationFeedback";
      feedback.setAttribute("role", "status");
      feedback.setAttribute("aria-live", "polite");
      feedback.className = "caretaker-invitation-feedback";
      form.append(feedback);
    }
    const startDateInput = document.getElementById("caretakerTenantStart");
    if (startDateInput && !startDateInput.value) startDateInput.value = new Date().toISOString().slice(0, 10);
    form.onsubmit = async event => {
      event.preventDefault();
      feedback.textContent = "";
      feedback.classList.remove("error", "success");
      if (!form.checkValidity()) {
        const invalidField = form.querySelector(":invalid");
        feedback.textContent = invalidField ? "Please complete the highlighted field: " + (invalidField.labels?.[0]?.textContent || invalidField.getAttribute("aria-label") || invalidField.name || "required information") + "." : "Please complete all required fields.";
        feedback.classList.add("error");
        form.reportValidity();
        return;
      }
      const selectedUnit = (snapshot.units || []).find(unit => unit.id === unitSelect.value);
      if (!selectedUnit) {
        feedback.textContent = "No vacant unit is selected. Refresh the tenant list and choose an available unit.";
        feedback.classList.add("error");
        return;
      }
      const submit = form.querySelector('button[type="submit"]');
      const originalLabel = submit.textContent;
      submit.disabled = true;
      submit.textContent = "Sending invitation…";
      feedback.textContent = "Sending invitation. Please wait…";
      try {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 30000);
        let create;
        try {
          create = await fetch("/api/caretaker-tenants", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
            body: JSON.stringify({
              propertyId: propertySelect.value, unitId: selectedUnit.id,
              fullName: document.getElementById("caretakerTenantName").value.trim(),
              email: document.getElementById("caretakerTenantEmail").value.trim(),
              phone: document.getElementById("caretakerTenantPhone").value.trim(),
              startDate: startDateInput.value,
              monthlyRent: Number(document.getElementById("caretakerTenantRent").value),
              depositAmount: Number(document.getElementById("caretakerTenantDeposit").value)
            }),
            signal: controller.signal
          });
        } finally {
          window.clearTimeout(timeout);
        }
        const result = await create.json().catch(() => ({}));
        if (!create.ok) throw new Error(result.error || "The server could not create the tenant invitation.");
        if (!result.invitePath) throw new Error("The invitation was created but the server did not return its link. Refresh the tenant list before trying again.");
        const inviteUrl = new URL(result.invitePath, window.location.origin).href;
        let copied = false;
        try {
          await navigator.clipboard.writeText(inviteUrl);
          copied = true;
        } catch (error) {
          feedback.textContent = "Invitation created. Copy this link to share it: " + inviteUrl;
        }
        form.reset();
        document.getElementById("caretakerTenantDeposit").value = "0";
        startDateInput.value = new Date().toISOString().slice(0, 10);
        feedback.textContent = copied
          ? "Invitation created successfully. The invitation link has been copied."
          : feedback.textContent;
        feedback.classList.add("success");
        const refreshed = await fetch("/api/caretaker-tenants", { headers: { Authorization: "Bearer " + token } });
        const next = await refreshed.json().catch(() => ({}));
        if (refreshed.ok) renderCaretakerTenants(next);
        else feedback.textContent += " The invitation is saved, but the list could not refresh; reload this page to see it.";
      } catch (error) {
        feedback.textContent = error.name === "AbortError"
          ? "The request took too long. Check your connection, then refresh the tenant list before sending again."
          : (error.message || "Could not send the invitation. Please try again.");
        feedback.classList.remove("success");
        feedback.classList.add("error");
      } finally {
        submit.disabled = false;
        submit.textContent = originalLabel;
      }
    };
    tenantList.replaceChildren();
    (snapshot.tenants || []).forEach(tenant => {
      const card = document.createElement("article"); card.className = "caretaker-tenant-card";
      const heading = document.createElement("h3"); heading.textContent = tenant.full_name;
      const detail = document.createElement("p"); detail.textContent = [tenant.property_name, "Unit " + tenant.unit_number, tenant.phone, tenant.email].filter(Boolean).join(" · ");
      const terms = document.createElement("small"); terms.textContent = "KSh " + Number(tenant.monthly_rent).toLocaleString("en-KE") + " / month · Started " + new Date(tenant.start_date + "T00:00:00").toLocaleDateString("en-KE");
      card.append(heading,detail,terms); tenantList.append(card);
    });
    if (!tenantList.children.length) { const empty=document.createElement("div");empty.className="caretaker-empty";empty.textContent="No active tenant records are linked to your assigned properties.";tenantList.append(empty); }
    invitationList.replaceChildren();
    (snapshot.invitations || []).forEach(invite => {
      const card=document.createElement("article");card.className="caretaker-tenant-card caretaker-pending-tenant";
      const heading=document.createElement("h3");heading.textContent=invite.full_name+" · Invitation pending";
      const detail=document.createElement("p");detail.textContent=[invite.property_name,"Unit "+invite.unit_number,invite.email,invite.phone].join(" · ");
      const terms=document.createElement("small");terms.textContent="Expires "+new Date(invite.expires_at).toLocaleString("en-KE");
      const revoke=document.createElement("button");revoke.type="button";revoke.textContent="Revoke invitation";
      revoke.onclick=async()=>{revoke.disabled=true;try{const response=await fetch("/api/caretaker-tenants",{method:"PATCH",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({invitationId:invite.id})});const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||"Could not revoke invitation.");const refreshed=await fetch("/api/caretaker-tenants",{headers:{Authorization:"Bearer "+token}});const next=await refreshed.json().catch(()=>({}));if(refreshed.ok)renderCaretakerTenants(next);}catch(error){showMessage(error.message);revoke.disabled=false;}};
      card.append(heading,detail,terms,revoke);invitationList.append(card);
    });
    if (!invitationList.children.length) { const empty=document.createElement("div");empty.className="caretaker-empty";empty.textContent="No pending tenant invitations.";invitationList.append(empty); }
  }
  renderCaretakerTenants(tenantData);
  function renderCaretakerFinance(snapshot) {
    const tenancySelect=document.getElementById("caretakerRentTenancy");
    const propertySelect=document.getElementById("caretakerRemitProperty");
    const pickHost=document.getElementById("caretakerRemitPayments");
    const paymentHost=document.getElementById("caretakerRentPaymentRows");
    const reportHost=document.getElementById("caretakerRemittanceRows");
    const today=new Date().toISOString().slice(0,10);
    const currentMonth=today.slice(0,7);
    const monthStart=currentMonth+"-01";
    const rentMonth=document.getElementById("caretakerRentMonth");
    const rentDate=document.getElementById("caretakerRentDate");
    const remitStart=document.getElementById("caretakerRemitStart");
    const remitEnd=document.getElementById("caretakerRemitEnd");
    if(!rentMonth.value) rentMonth.value=currentMonth;
    if(!rentDate.value) rentDate.value=today;
    if(!remitStart.value) remitStart.value=monthStart;
    if(!remitEnd.value) remitEnd.value=today;
    tenancySelect.replaceChildren();
    (snapshot.tenancies||[]).forEach(tenancy=>{
      const option=document.createElement("option");option.value=tenancy.tenancy_id;
      option.textContent=tenancy.tenant_name+" · "+tenancy.property_name+" / "+tenancy.unit_number;
      tenancySelect.append(option);
    });
    function syncRentAmount(){
      const tenancy=(snapshot.tenancies||[]).find(item=>item.tenancy_id===tenancySelect.value);
      document.getElementById("caretakerRentAmount").value=tenancy?String(Number(tenancy.monthly_rent)):"";
    }
    tenancySelect.onchange=syncRentAmount;syncRentAmount();
    propertySelect.replaceChildren();
    (tenantData.properties||[]).forEach(property=>{const option=document.createElement("option");option.value=property.id;option.textContent=property.name;propertySelect.append(option);});
    function renderPaymentPicks(){
      pickHost.replaceChildren();
      const propertyId=propertySelect.value;
      const start=remitStart.value;const end=remitEnd.value;
      const available=(snapshot.payments||[]).filter(payment=>!payment.remittance_status&&payment.property_id===propertyId&&String(payment.received_on).slice(0,10)>=start&&String(payment.received_on).slice(0,10)<=end);
      if(!available.length){const empty=document.createElement("p");empty.className="caretaker-remit-empty";empty.textContent="No unremitted payments for this property and date range.";pickHost.append(empty);return;}
      const title=document.createElement("strong");title.textContent="Select payments to include";pickHost.append(title);
      available.forEach(payment=>{
        const label=document.createElement("label");label.className="caretaker-remit-pick";
        const check=document.createElement("input");check.type="checkbox";check.name="remittancePayment";check.value=payment.id;
        const copy=document.createElement("span");copy.textContent=payment.tenant_name+" · Unit "+payment.unit_number+" · KSh "+Number(payment.amount).toLocaleString("en-KE")+" · "+new Date(payment.received_on).toLocaleDateString("en-KE");
        label.append(check,copy);pickHost.append(label);
      });
    }
    propertySelect.onchange=renderPaymentPicks;remitStart.onchange=renderPaymentPicks;remitEnd.onchange=renderPaymentPicks;renderPaymentPicks();
    document.getElementById("caretakerRentForm").onsubmit=async event=>{
      event.preventDefault();const submit=event.currentTarget.querySelector('button[type="submit"]');submit.disabled=true;
      try{
        const response=await fetch("/api/caretaker-finances",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({
          type:"payment",tenancyId:tenancySelect.value,periodMonth:rentMonth.value,
          amount:Number(document.getElementById("caretakerRentAmount").value),
          method:document.getElementById("caretakerRentMethod").value,
          receivedOn:rentDate.value,reference:document.getElementById("caretakerRentReference").value.trim()
        })});
        const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||"Could not record payment.");
        showMessage("Tenant payment recorded. It is not yet a landlord-confirmed remittance.",true);
        document.getElementById("caretakerRentReference").value="";
        await refreshCaretakerFinance();
      }catch(error){showMessage(error.message);}finally{submit.disabled=false;}
    };
    document.getElementById("caretakerRemittanceForm").onsubmit=async event=>{
      event.preventDefault();const submit=event.currentTarget.querySelector('button[type="submit"]');
      const paymentIds=[...pickHost.querySelectorAll('input[name="remittancePayment"]:checked')].map(input=>input.value);
      if(!paymentIds.length){showMessage("Select at least one unremitted payment.");return;}
      submit.disabled=true;
      try{
        const response=await fetch("/api/caretaker-finances",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({
          type:"remittance",propertyId:propertySelect.value,paymentIds,periodStart:remitStart.value,periodEnd:remitEnd.value,
          notes:document.getElementById("caretakerRemitNotes").value.trim()
        })});
        const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||"Could not submit remittance.");
        showMessage("Remittance report sent to the landlord for confirmation.",true);
        document.getElementById("caretakerRemitNotes").value="";
        await refreshCaretakerFinance();
      }catch(error){showMessage(error.message);}finally{submit.disabled=false;}
    };
    paymentHost.replaceChildren();
    (snapshot.payments||[]).forEach(payment=>{
      const card=document.createElement("article");card.className="caretaker-tenant-card";
      const heading=document.createElement("h3");heading.textContent=payment.tenant_name+" · KSh "+Number(payment.amount).toLocaleString("en-KE");
      const detail=document.createElement("p");detail.textContent=[payment.property_name,"Unit "+payment.unit_number,payment.method,String(payment.payment_reference||"No reference")].join(" · ");
      const status=document.createElement("small");status.textContent=(payment.remittance_status?"Remittance "+payment.remittance_status:"Not yet remitted")+" · "+new Date(payment.received_on).toLocaleString("en-KE");
      card.append(heading,detail,status);paymentHost.append(card);
    });
    if(!paymentHost.children.length){const empty=document.createElement("div");empty.className="caretaker-empty";empty.textContent="No rent payments have been recorded yet.";paymentHost.append(empty);}
    reportHost.replaceChildren();
    (snapshot.remittances||[]).forEach(report=>{
      const card=document.createElement("article");card.className="caretaker-tenant-card";
      const heading=document.createElement("h3");heading.textContent=report.property_name+" · KSh "+Number(report.amount_reported).toLocaleString("en-KE");
      const detail=document.createElement("p");detail.textContent="Period "+new Date(report.period_start+"T00:00:00").toLocaleDateString("en-KE")+" – "+new Date(report.period_end+"T00:00:00").toLocaleDateString("en-KE");
      const status=document.createElement("small");status.textContent="Status: "+report.status+" · Submitted "+new Date(report.submitted_at).toLocaleString("en-KE");
      card.append(heading,detail,status);reportHost.append(card);
    });
    if(!reportHost.children.length){const empty=document.createElement("div");empty.className="caretaker-empty";empty.textContent="No remittance reports have been submitted yet.";reportHost.append(empty);}
  }
  async function refreshCaretakerFinance(){
    const response=await fetch("/api/caretaker-finances",{headers:{Authorization:"Bearer "+token}});
    const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"Could not refresh rent records.");
    renderCaretakerFinance(data);
  }
  renderCaretakerFinance(financeData);
  const moveOutResponse=await fetch("/api/move-outs",{headers:{Authorization:"Bearer "+token}});
  const moveOutData=await moveOutResponse.json().catch(()=>({}));
  if(!moveOutResponse.ok){clearStatus("Move-out requests unavailable",moveOutData.error||"Could not load move-out requests.");addSignOut();return;}
  function renderCaretakerMoveOuts(snapshot){
    const host=document.getElementById("caretakerMoveOutRequests");host.replaceChildren();
    (snapshot.requests||[]).forEach(request=>{
      const card=document.createElement("article");card.className="caretaker-tenant-card";
      const heading=document.createElement("h3");heading.textContent=request.tenant_name+" · Unit "+request.unit_number;
      const detail=document.createElement("p");detail.textContent=[request.property_name,"Requested "+new Date(request.requested_move_out_date+"T00:00:00").toLocaleDateString("en-KE"),request.tenant_phone||""].filter(Boolean).join(" · ");
      const reason=document.createElement("small");reason.textContent=request.reason||"No reason provided";
      const form=document.createElement("form");form.className="caretaker-inspection-form";
      const notes=document.createElement("textarea");notes.required=true;notes.minLength=5;notes.maxLength=2000;notes.placeholder="Record the unit condition and inspection notes";
      const keyLabel=document.createElement("label");keyLabel.className="caretaker-key-check";
      const keys=document.createElement("input");keys.type="checkbox";keys.checked=request.keys_returned===true;
      const keyText=document.createElement("span");keyText.textContent="Keys have been returned";
      keyLabel.append(keys,keyText);
      const submit=document.createElement("button");submit.type="submit";submit.textContent="Submit inspection";
      form.append(notes,keyLabel,submit);
      form.onsubmit=async event=>{event.preventDefault();submit.disabled=true;try{
        const response=await fetch("/api/move-outs",{method:"PATCH",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({requestId:request.id,conditionNotes:notes.value.trim(),keysReturned:keys.checked})});
        const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||"Could not submit inspection.");
        const refreshed=await fetch("/api/move-outs",{headers:{Authorization:"Bearer "+token}});const next=await refreshed.json().catch(()=>({}));if(refreshed.ok)renderCaretakerMoveOuts(next);
        showMessage("Inspection submitted for landlord review.",true);
      }catch(error){showMessage(error.message);submit.disabled=false;}};
      card.append(heading,detail,reason,form);host.append(card);
    });
    if(!host.children.length){const empty=document.createElement("div");empty.className="caretaker-empty";empty.textContent="No move-out requests are awaiting inspection.";host.append(empty);}
  }
  renderCaretakerMoveOuts(moveOutData);

  const serviceResponse = await fetch("/api/service-requests", { headers: { Authorization: "Bearer " + token } });
  const serviceData = await serviceResponse.json().catch(() => ({}));
  if (!serviceResponse.ok) {
    clearStatus("Service requests unavailable", serviceData.error || "Could not load unit service requests.");
    addSignOut();
    return;
  }
  const serviceUnit = document.getElementById("caretakerServiceUnit");
  serviceUnit.replaceChildren();
  (serviceData.units || []).forEach(unit => {
    const option = document.createElement("option");
    option.value = unit.id;
    option.textContent = unit.property_name + " · Unit " + unit.unit_number + " (" + unit.status.replace(/_/g," ") + ")";
    serviceUnit.append(option);
  });
  const serviceHost = document.getElementById("caretakerServiceRequestList");
  function renderCaretakerServiceRequests(snapshot) {
    serviceHost.replaceChildren();
    (snapshot.requests || []).forEach(request => {
      const card = document.createElement("article");
      card.className = "caretaker-service-card";
      const heading = document.createElement("h3");
      heading.textContent = request.title + " · " + request.property_name + " / Unit " + request.unit_number;
      const detail = document.createElement("p");
      detail.textContent = request.description;
      const meta = document.createElement("small");
      meta.textContent = "Status: " + request.status.replace(/_/g," ") + " · Reported " + new Date(request.created_at).toLocaleString("en-KE");
      card.append(heading,detail,meta);
      if (request.resolution_notes) {
        const note = document.createElement("p");
        note.textContent = "Landlord update: " + request.resolution_notes;
        card.append(note);
      }
      serviceHost.append(card);
    });
    if (!serviceHost.children.length) {
      const empty = document.createElement("div");
      empty.className = "caretaker-empty";
      empty.textContent = "No service reports have been submitted yet.";
      serviceHost.append(empty);
    }
  }
  renderCaretakerServiceRequests(serviceData);
  document.getElementById("caretakerServiceRequestForm").onsubmit = async event => {
    event.preventDefault();
    const submit = event.currentTarget.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const response = await fetch("/api/service-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({
          unitId: serviceUnit.value,
          title: document.getElementById("caretakerServiceTitle").value.trim(),
          description: document.getElementById("caretakerServiceDescription").value.trim()
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not send the service report.");
      event.currentTarget.reset();
      const refreshed = await fetch("/api/service-requests", { headers: { Authorization: "Bearer " + token } });
      const next = await refreshed.json().catch(() => ({}));
      if (refreshed.ok) renderCaretakerServiceRequests(next);
      showMessage("Service report sent to the landlord.", true);
    } catch (error) {
      showMessage(error.message);
    } finally {
      submit.disabled = false;
    }
  };

  document.querySelectorAll("[data-caretaker-target]").forEach(button => {
    button.addEventListener("click", () => {
      const target = document.getElementById(button.dataset.caretakerTarget);
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      document.querySelectorAll("[data-caretaker-target]").forEach(item => item.classList.toggle("active", item === button));
    });
  });

  document.getElementById("caretakerAddTenant").onclick = () => {
    const wrap = document.getElementById("caretakerTenantFormWrap");
    wrap.hidden = !wrap.hidden;
  };
  document.getElementById("caretakerTenantCancel").onclick = () => { document.getElementById("caretakerTenantFormWrap").hidden = true; };

  const enquiryHost = document.getElementById("caretakerEnquiryList");
  enquiryHost.replaceChildren();
  (data.enquiries || []).forEach((enquiry) => {
    const card = document.createElement("article");
    card.className = "caretaker-enquiry-card";
    const top = document.createElement("div");
    top.className = "caretaker-enquiry-top";
    const heading = document.createElement("h3");
    heading.textContent = enquiry.full_name || "Rental enquiry";
    const status = document.createElement("span");
    status.className = "status " + String(enquiry.status || "new").toLowerCase().replace(/[^a-z]/g, "");
    status.textContent = String(enquiry.status || "New").replace(/_/g, " ");
    top.append(heading, status);
    const detail = document.createElement("p");
    detail.textContent = enquiry.message || "No message supplied.";
    const meta = document.createElement("div");
    meta.className = "caretaker-enquiry-meta";
    meta.textContent = [enquiry.phone, enquiry.headline, enquiry.property_name, enquiry.unit_number ? "Unit " + enquiry.unit_number : "", enquiry.created_at ? new Date(enquiry.created_at).toLocaleString() : ""].filter(Boolean).join(" · ");
    card.append(top, detail, meta);
    enquiryHost.append(card);
  });
  if (!enquiryHost.children.length) {
    const empty = document.createElement("div");
    empty.className = "caretaker-empty";
    empty.textContent = "There are no rental enquiries for your assigned properties yet.";
    enquiryHost.append(empty);
  }

  document.getElementById("caretakerSignOut").onclick = async () => {
    await auth.signOut();
    window.location.reload();
  };
}

async function getToken({ waitForSession = false } = {}) {
  const attempts = waitForSession ? 4 : 1;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const result = await auth.getSession();
      const token = result?.data?.session?.token || "";
      if (token) return token;
    } catch (error) {
      if (attempt === attempts - 1) throw error;
    }
    if (attempt < attempts - 1) {
      await new Promise(resolve => window.setTimeout(resolve, 120));
    }
  }
  return "";
}

async function uploadProfilePhoto(token, file) {
  if (!file) throw new Error("Choose a profile photo before continuing.");
  const request = await fetch("/api/profile-photo", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ contentType: file.type, size: file.size }) });
  const signed = await request.json().catch(() => ({}));
  if (!request.ok) throw new Error(signed.error || "Could not prepare the profile photo upload.");
  const upload = await fetch(signed.uploadUrl, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
  if (!upload.ok) throw new Error("The profile photo could not be uploaded. Please try again.");
  return { profilePhotoKey: signed.key, profilePhotoType: signed.contentType };
}

async function registerProfile(token, details) {
  if ((details.accountType === "landlord" || details.accountType === "caretaker") && !details.profilePhotoKey && pendingProfilePhoto) {
    Object.assign(details, await uploadProfilePhoto(token, pendingProfilePhoto));
  }
  const response = await fetch("/api/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(details)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Registration could not be completed.");
  sessionStorage.removeItem("novaPendingRegistration");
  sessionStorage.removeItem("novaPendingEmail");
  sessionStorage.removeItem("novaEmailVerifiedPending");
  if (details.invitationToken || details.tenantInvitationToken || details.acceptTenantInvitation) {
    window.history.replaceState({}, "", window.location.pathname);
    sessionStorage.removeItem("novaCaretakerInviteToken");
    sessionStorage.removeItem("novaCaretakerInviteEmail");
    sessionStorage.removeItem("novaTenantInviteToken");
    sessionStorage.removeItem("novaTenantInviteEmail");
    // Clear the in-memory invitation too; otherwise the following sign-in
    // tries to accept the already-consumed single-use token a second time.
    caretakerInviteToken = "";
    caretakerInviteEmail = "";
    tenantInviteToken = "";
    tenantInviteEmail = "";
  }
  pendingProfilePhoto = null;
  if (profilePhotoFileName) profilePhotoFileName.textContent = "No photo selected";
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

async function loadVacancies(token, user) {
  const portal = document.getElementById("regularPortal");
  const results = document.getElementById("vacancyResults");
  const skeletons = document.getElementById("vacancySkeletons");
  const search = document.getElementById("vacancySearch");
  const searchButton = document.getElementById("vacancySearchButton");
  const summary = document.getElementById("vacancySummary");
  if (!portal || !results || !skeletons || !search) throw new Error("The rental discovery page could not be opened.");
  gate.hidden = true;
  const landlordWorkspace = document.querySelector(".layout");
  const caretakerWorkspace = document.getElementById("caretakerPortal");
  const tenantWorkspace = document.getElementById("tenantPortal");
  const adminWorkspace = document.getElementById("adminPortal");
  if (landlordWorkspace) landlordWorkspace.hidden = true;
  if (caretakerWorkspace) caretakerWorkspace.hidden = true;
  if (tenantWorkspace) tenantWorkspace.hidden = true;
  if (adminWorkspace) adminWorkspace.hidden = true;
  portal.hidden = false;
  document.body.classList.add("portal-active");
  const backToWorkspace = document.getElementById("portalBackToWorkspace");
  const canReturnToWorkspace = ["landlord","caretaker","tenant","platform_admin"].includes(user?.role);
  if (backToWorkspace) {
    backToWorkspace.hidden = !canReturnToWorkspace;
    backToWorkspace.onclick = () => {
      portal.hidden = true;
      portal.classList.remove("menu-open");
      document.body.classList.remove("portal-active");
      if (user.role === "landlord" && landlordWorkspace) landlordWorkspace.hidden = false;
      if (user.role === "caretaker" && caretakerWorkspace) caretakerWorkspace.hidden = false;
      if (user.role === "tenant" && tenantWorkspace) tenantWorkspace.hidden = false;
      if (user.role === "platform_admin" && adminWorkspace) adminWorkspace.hidden = false;
      backToWorkspace.hidden = true;
    };
  }
  document.body.classList.remove("auth-locked");
  // The public rental discovery site uses a fixed property-photo background; no theme switcher.
  document.body.removeAttribute("data-theme");
  const portalMenuToggle = document.getElementById("portalMenuToggle");
  const portalNav = portal.querySelector(".portal-nav");
  let portalSidebarOverlay = document.getElementById("portalSidebarOverlay");
  if (!portalSidebarOverlay) {
    portalSidebarOverlay = document.createElement("button");
    portalSidebarOverlay.type = "button";
    portalSidebarOverlay.id = "portalSidebarOverlay";
    portalSidebarOverlay.className = "portal-sidebar-overlay";
    portalSidebarOverlay.setAttribute("aria-label", "Close navigation");
    portalSidebarOverlay.hidden = true;
    portal.querySelector(".portal-header")?.after(portalSidebarOverlay);
  }
  function closePortalSidebar() {
    portal.classList.remove("menu-open");
    portalNav?.classList.remove("is-open");
    portalSidebarOverlay.hidden = true;
    portalMenuToggle?.setAttribute("aria-expanded", "false");
    portalMenuToggle?.setAttribute("aria-label", "Open navigation");
    portalMenuToggle?.setAttribute("title", "Open navigation");
  }
  if (portalMenuToggle && portalNav) {
    portalMenuToggle.onclick = () => {
      const open = !portal.classList.contains("menu-open");
      portal.classList.toggle("menu-open", open);
      portalNav.classList.toggle("is-open", open);
      portalSidebarOverlay.hidden = !open;
      portalMenuToggle.setAttribute("aria-expanded", String(open));
      portalMenuToggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
      portalMenuToggle.setAttribute("title", open ? "Close navigation" : "Open navigation");
    };
    portalSidebarOverlay.onclick = closePortalSidebar;
    portalNav.querySelectorAll("a").forEach(link => {
      link.onclick = closePortalSidebar;
    });
    const portalAccessButton = document.getElementById("portalSignOut");
    if (portalAccessButton) {
      const hasWorkspaceSession = Boolean(token && user);
      portalAccessButton.textContent = hasWorkspaceSession ? "Sign out" : "Sign in";
      portalAccessButton.onclick = async () => {
        closePortalSidebar();
        if (!hasWorkspaceSession) {
          openNovaAuth("login");
          return;
        }
        portalAccessButton.disabled = true;
        try {
          await auth.signOut();
          document.getElementById("authPassword").value = "";
          portal.hidden = false;
          document.body.classList.add("portal-active");
          await loadVacancies(null, null);
        } catch (error) {
          showMessage(error.message || "Could not sign out. Please try again.");
        } finally {
          portalAccessButton.disabled = false;
        }
      };
    }
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && portal.classList.contains("menu-open")) closePortalSidebar();
    });
  }
  let requestNumber = 0;
  async function renderVacancies() {
    const currentRequest = ++requestNumber;
    const query = search.value.trim();
    const typeFilter = document.getElementById("listingTypeFilter")?.value || "all";
    const areaFilter = document.getElementById("listingAreaFilter")?.value || "";
    const sortFilter = document.getElementById("listingSortFilter")?.value || "newest";
    results.replaceChildren();
    skeletons.hidden = false;
    skeletons.innerHTML = '<article class="vacancy-skeleton"></article><article class="vacancy-skeleton"></article><article class="vacancy-skeleton"></article>';
    summary.textContent = query ? "Searching properties in " + query + "…" : "Loading property directory…";
    try {
      const params = new URLSearchParams({ q: query, filter: typeFilter, area: areaFilter, sort: sortFilter });
      const response = await fetch("/api/vacancies?" + params.toString());
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not load property listings.");
      if (currentRequest !== requestNumber) return;
      skeletons.hidden = true;
      results.replaceChildren();
      const properties = Array.isArray(data.properties) ? data.properties : [];
      const areaSelect = document.getElementById("listingAreaFilter");
      if (areaSelect) {
        const selectedArea = areaSelect.value;
        areaSelect.replaceChildren(new Option("All areas", ""));
        (data.areas || []).forEach(area => areaSelect.add(new Option(area, area)));
        areaSelect.value = (data.areas || []).includes(selectedArea) ? selectedArea : "";
      }
      summary.textContent = properties.length
        ? properties.length + " propert" + (properties.length === 1 ? "y" : "ies") + " to explore" + (areaFilter ? " in " + areaFilter : "") + (typeFilter === "vacant" ? " with published vacancies" : typeFilter === "sale" ? " available for sale" : "")
        : "No properties match these filters yet.";
      if (!properties.length) {
        const empty = document.createElement("div");
        empty.className = "portal-empty";
        empty.innerHTML = '<div class="portal-empty-art" aria-hidden="true"><span>⌂</span><i></i><i></i><i></i></div><div class="portal-empty-copy"><span class="portal-empty-kicker">NOVA PROPERTY DIRECTORY</span><h3>No matching properties</h3><p>Try another area or change the filters to explore the full property directory.</p></div>';
        results.append(empty);
        return;
      }
      const fallbackPhotos = [
        "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1000&q=85",
        "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1000&q=85",
        "https://images.unsplash.com/photo-1600566753086-00f18fb6b3ea?auto=format&fit=crop&w=1000&q=85",
        "https://images.unsplash.com/photo-1600047509807-ba8f99d2cdde?auto=format&fit=crop&w=1000&q=85"
      ];
      const makeEnquiryForm = (property, vacancy, enquiryType, trigger) => {
        const form = document.createElement("form");
        form.className = "enquiry-form vacancy-enquiry-form";
        const name = document.createElement("input");
        name.placeholder = "Your full name";
        name.required = true;
        name.value = user?.fullName || "";
        const phone = document.createElement("input");
        phone.placeholder = "Your phone number";
        phone.type = "tel";
        phone.required = true;
        const note = document.createElement("textarea");
        note.placeholder = enquiryType === "sale" ? "Ask about the property, price or viewing" : "Ask a question or request a viewing";
        note.required = true;
        const submit = document.createElement("button");
        submit.type = "submit";
        submit.textContent = enquiryType === "sale" ? "Send sale enquiry" : "Send rental enquiry";
        form.append(name, phone, note, submit);
        trigger.replaceWith(form);
        form.addEventListener("submit", async event => {
          event.preventDefault();
          submit.disabled = true;
          submit.textContent = "Sending…";
          try {
            const sent = await fetch("/api/enquiries", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
              body: JSON.stringify({
                enquiryType,
                propertyId: property.id,
                listingId: vacancy?.id || "",
                fullName: name.value.trim(),
                phone: phone.value.trim(),
                message: note.value.trim()
              })
            });
            const result = await sent.json().catch(() => ({}));
            if (!sent.ok) throw new Error(result.error || "Could not send enquiry.");
            const success = document.createElement("div");
            success.className = "enquiry-success";
            const heading = document.createElement("b");
            heading.textContent = "Enquiry sent";
            const message = document.createElement("span");
            message.textContent = enquiryType === "sale"
              ? "Your enquiry has been sent to the property landlord."
              : result.routedToCaretaker ? "The property's caretaker will follow up with you." : "Your enquiry is recorded for the property team.";
            success.append(heading, message);
            form.replaceChildren(success);
          } catch (error) {
            submit.disabled = false;
            submit.textContent = enquiryType === "sale" ? "Send sale enquiry" : "Send rental enquiry";
            showMessage(error.message);
          }
        });
      };
      const openProperty = property => {
        document.querySelector(".property-detail-overlay")?.remove();
        const overlay = document.createElement("div");
        overlay.className = "property-detail-overlay";
        const panel = document.createElement("section");
        panel.className = "property-detail-panel";
        panel.setAttribute("role", "dialog");
        panel.setAttribute("aria-modal", "true");
        panel.setAttribute("aria-label", property.name + " details");
        const top = document.createElement("div");
        top.className = "property-detail-top";
        const heading = document.createElement("div");
        const kicker = document.createElement("span");
        kicker.className = "portal-kicker";
        kicker.textContent = "PROPERTY DETAILS";
        const title = document.createElement("h2");
        title.textContent = property.name;
        heading.append(kicker, title);
        const close = document.createElement("button");
        close.type = "button";
        close.className = "property-detail-close";
        close.setAttribute("aria-label", "Close property details");
        close.textContent = "×";
        close.onclick = () => overlay.remove();
        top.append(heading, close);
        panel.append(top);
        const gallery = document.createElement("div");
        gallery.className = "property-detail-gallery";
        const galleryPhotos = property.photos?.length ? property.photos : [fallbackPhotos[0]];
        galleryPhotos.slice(0, 10).forEach((src, photoIndex) => {
          const image = document.createElement("img");
          image.src = src;
          image.alt = property.photos?.length ? property.name + " property photo " + (photoIndex + 1) : "Illustrative Nova property photo";
          image.loading = "lazy";
          gallery.append(image);
        });
        panel.append(gallery);
        const location = document.createElement("p");
        location.className = "vacancy-location";
        location.textContent = [property.address, property.county].filter(Boolean).join(" · ");
        panel.append(location);
        const status = document.createElement("div");
        status.className = "property-detail-badges";
        if (Number(property.available_units) > 0) {
          const vacant = document.createElement("span");
          vacant.className = "vacancy-status";
          vacant.textContent = property.available_units + (Number(property.available_units) === 1 ? " vacancy available" : " vacancies available");
          status.append(vacant);
        }
        if (property.sale_enabled) {
          const sale = document.createElement("span");
          sale.className = "property-sale-status";
          sale.textContent = "For sale";
          status.append(sale);
        }
        if (status.childNodes.length) panel.append(status);
        if (property.vacancies?.length) {
          const rentalsTitle = document.createElement("h3");
          rentalsTitle.className = "property-detail-section-title";
          rentalsTitle.textContent = "Available rental units";
          panel.append(rentalsTitle);
          property.vacancies.forEach(vacancy => {
            const unit = document.createElement("article");
            unit.className = "property-unit-card";
            const unitTitle = document.createElement("h4");
            unitTitle.textContent = vacancy.headline || "Available unit " + vacancy.unit_number;
            const unitInfo = document.createElement("p");
            unitInfo.textContent = "Unit " + vacancy.unit_number + (vacancy.bedrooms ? " · " + vacancy.bedrooms + " bedrooms" : "");
            const rent = document.createElement("strong");
            rent.className = "vacancy-price";
            rent.textContent = "KSh " + Number(vacancy.monthly_rent || 0).toLocaleString("en-KE") + " / month";
            const description = document.createElement("p");
            description.textContent = vacancy.description || "Contact the caretaker for more information.";
            if (token && user?.role === "regular_user") {
              const enquire = document.createElement("button");
              enquire.type = "button";
              enquire.className = "vacancy-enquire";
              enquire.textContent = "Send caretaker enquiry";
              enquire.onclick = () => makeEnquiryForm(property, vacancy, "rental", enquire);
              unit.append(unitTitle, unitInfo, rent, description, enquire);
            } else {
              const contact = property.caretaker || null;
              const contactCard = document.createElement("div");
              contactCard.className = "vacancy-caretaker-contact";
              const contactHeading = document.createElement("strong");
              contactHeading.textContent = "Caretaker contact";
              const contactName = document.createElement("span");
              contactName.textContent = contact?.name || "Caretaker contact not available";
              contactCard.append(contactHeading, contactName);
              const contactActions = document.createElement("div");
              contactActions.className = "vacancy-enquiry-actions";
              if (contact?.phone) {
                const call = document.createElement("a");
                call.className = "vacancy-enquire";
                call.href = "tel:" + contact.phone;
                call.textContent = "Call caretaker";
                contactActions.append(call);
              }
              if (contact?.email) {
                const email = document.createElement("a");
                email.className = "vacancy-enquire";
                email.href = "mailto:" + contact.email;
                email.textContent = "Email caretaker";
                contactActions.append(email);
              }
              if (!contactActions.children.length) {
                const unavailable = document.createElement("p");
                unavailable.className = "property-directory-note";
                unavailable.textContent = "Caretaker contact details have not been published for this vacancy yet.";
                contactActions.append(unavailable);
              }
              unit.append(unitTitle, unitInfo, rent, description, contactCard, contactActions);
            }
            panel.append(unit);
          });
        }
        if (property.sale_enabled) {
          const saleBlock = document.createElement("article");
          saleBlock.className = "property-sale-card";
          const saleTitle = document.createElement("h3");
          saleTitle.textContent = "Property for sale";
          const asking = document.createElement("strong");
          asking.textContent = property.asking_price ? "Asking price: KSh " + Number(property.asking_price).toLocaleString("en-KE") : "Contact landlord for asking price";
          const details = document.createElement("p");
          details.textContent = property.sale_description || "Contact the landlord to learn more about this property.";
          if (token && user?.role === "regular_user") {
            const enquire = document.createElement("button");
            enquire.type = "button";
            enquire.className = "vacancy-enquire";
            enquire.textContent = "Enquire from landlord";
            enquire.onclick = () => makeEnquiryForm(property, null, "sale", enquire);
            saleBlock.append(saleTitle, asking, details, enquire);
          } else {
            saleBlock.append(saleTitle, asking, details);
          }
          panel.append(saleBlock);
        }
        if (!property.vacancies?.length && !property.sale_enabled) {
          const note = document.createElement("p");
          note.className = "property-directory-note";
          note.textContent = "This property is listed in the Nova directory. Contact details and availability are shared through the relevant property team when listings are published.";
          panel.append(note);
        }
        overlay.append(panel);
        overlay.addEventListener("click", event => { if (event.target === overlay) overlay.remove(); });
        document.addEventListener("keydown", function closeOnEscape(event) {
          if (event.key === "Escape") {
            overlay.remove();
            document.removeEventListener("keydown", closeOnEscape);
          }
        }, { once: true });
        portal.append(overlay);
        close.focus();
      };
      properties.forEach((property, index) => {
        const card = document.createElement("article");
        card.className = "vacancy-card property-directory-card";
        const imageWrap = document.createElement("div");
        imageWrap.className = "vacancy-photo-wrap";
        const image = document.createElement("img");
        image.src = property.photos?.[0] || fallbackPhotos[index % fallbackPhotos.length];
        image.alt = property.photos?.length ? property.name + " property photo" : "Illustrative Nova home photo";
        image.loading = "lazy";
        image.onerror = () => { imageWrap.classList.add("vacancy-photo-fallback"); image.removeAttribute("src"); };
        imageWrap.append(image);
        const badges = document.createElement("div");
        badges.className = "property-card-badges";
        if (Number(property.available_units) > 0) {
          const vacant = document.createElement("span");
          vacant.className = "vacancy-status";
          vacant.textContent = Number(property.available_units) + (Number(property.available_units) === 1 ? " vacancy" : " vacancies");
          badges.append(vacant);
        }
        if (property.sale_enabled) {
          const sale = document.createElement("span");
          sale.className = "property-sale-status";
          sale.textContent = "For sale";
          badges.append(sale);
        }
        if (badges.childNodes.length) imageWrap.append(badges);
        const photoNote = document.createElement("span");
        photoNote.className = "vacancy-photo-note";
        photoNote.textContent = property.photos?.length ? property.photos.length + " property photo" + (property.photos.length === 1 ? "" : "s") : "Illustrative photo";
        imageWrap.append(photoNote);
        const body = document.createElement("div");
        body.className = "vacancy-card-body";
        const title = document.createElement("h3");
        title.textContent = property.name;
        const place = document.createElement("p");
        place.className = "vacancy-location";
        place.textContent = [property.address, property.county].filter(Boolean).join(" · ");
        const facts = document.createElement("div");
        facts.className = "vacancy-facts";
        const units = document.createElement("span");
        units.textContent = Number(property.total_units || 0) + " total units";
        const view = document.createElement("span");
        view.textContent = "View property →";
        facts.append(units, view);
        const action = document.createElement("button");
        action.type = "button";
        action.className = "vacancy-enquire";
        action.textContent = Number(property.available_units) > 0 ? "View vacancies & caretaker contact" : "View photos & details";
        action.onclick = () => openProperty(property);
        body.append(title, place, facts, action);
        card.append(imageWrap, body);
        card.addEventListener("click", event => {
          if (!event.target.closest("button")) openProperty(property);
        });
        results.append(card);
      });
    } catch (error) {
      if (currentRequest !== requestNumber) return;
      skeletons.hidden = true;
      const fail = document.createElement("div");
      fail.className = "portal-empty";
      fail.textContent = error.message || "Listings are temporarily unavailable. Please try again.";
      results.append(fail);
      summary.textContent = "We could not load the property directory right now.";
    }
  }
  async function loadPublicReferralOffers() {
    const section = document.getElementById("portalReferralSection");
    const target = document.getElementById("portalReferralOffers");
    if (!section || !target) return;
    try {
      const response = await fetch("/api/referral-offers");
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Referral offers are unavailable.");
      target.replaceChildren();
      const offers = Array.isArray(data.offers) ? data.offers : [];
      if (!offers.length) { section.hidden = true; return; }
      offers.forEach(offer => {
        const card = document.createElement("article");
        card.className = "portal-referral-card";
        const kicker = document.createElement("span");
        kicker.className = "referral-kicker";
        kicker.textContent = "OFFICIAL NOVA OFFER";
        const title = document.createElement("h3");
        title.textContent = offer.title;
        const details = document.createElement("p");
        details.textContent = offer.details;
        const reward = document.createElement("div");
        reward.className = "portal-referral-reward";
        reward.textContent = offer.reward_text;
        const codeRow = document.createElement("div");
        codeRow.className = "portal-referral-code-row";
        const code = document.createElement("code");
        code.textContent = offer.coupon_code;
        const copy = document.createElement("button");
        copy.type = "button";
        copy.textContent = "Copy code";
        copy.onclick = async () => {
          try {
            await navigator.clipboard.writeText(offer.coupon_code);
            copy.textContent = "Copied!";
            window.setTimeout(() => copy.textContent = "Copy code", 1600);
          } catch (error) {
            copy.textContent = "Select code";
          }
        };
        codeRow.append(code,copy);
        const expiry = document.createElement("small");
        expiry.className = "portal-referral-expiry";
        expiry.textContent = "Offer ends " + new Intl.DateTimeFormat("en-KE",{day:"numeric",month:"short",year:"numeric"}).format(new Date(offer.expires_at));
        card.append(kicker,title,details,reward,codeRow,expiry);
        target.append(card);
      });
      section.hidden = false;
    } catch (error) {
      section.hidden = true;
      console.warn("Nova referral offers could not load:", error.message);
    }
  }
  await loadPublicReferralOffers();

  let debounce;
  search.addEventListener("input", () => {
    clearTimeout(debounce);
    debounce = setTimeout(renderVacancies, 320);
  });
  searchButton.onclick = renderVacancies;
  document.getElementById("listingTypeFilter")?.addEventListener("change", renderVacancies);
  document.getElementById("listingAreaFilter")?.addEventListener("change", renderVacancies);
  document.getElementById("listingSortFilter")?.addEventListener("change", renderVacancies);
  document.querySelectorAll("[data-location]").forEach(button => {
    button.onclick = () => { search.value = button.dataset.location; renderVacancies(); };
  });
  await renderVacancies();
}


async function loadSuperAdminPortal(token, user) {
  const portal = document.getElementById("adminPortal");
  if (!portal) throw new Error("The Super Admin workspace could not be opened.");
  const gate = document.getElementById("authGate");
  portal.hidden = false;
  gate.hidden = true;
  document.body.classList.remove("auth-locked", "portal-active");
  document.body.classList.add("admin-active");
  const name = user?.fullName || "Administrator";
  document.getElementById("adminWelcomeName").textContent = name.split(" ")[0];
  document.getElementById("adminProfileName").textContent = name;
  document.getElementById("adminContactName").textContent = name;
  const adminInitials = name.split(/\s+/).slice(0,2).map(part => part[0] || "").join("").toUpperCase() || "SA";
  document.getElementById("adminAvatar").textContent = adminInitials;
  document.getElementById("adminContactAvatar").textContent = adminInitials;
  document.getElementById("adminToday").textContent = new Intl.DateTimeFormat("en-KE",{weekday:"long",day:"numeric",month:"short",year:"numeric"}).format(new Date());

  let applications = [];
  const list = document.getElementById("adminApplicationList");
  const overviewList = document.getElementById("adminOverviewApplications");
  const search = document.getElementById("adminApplicationSearch");
  const navPending = document.getElementById("adminNavPending");
  const pendingMetric = document.getElementById("adminPendingMetric");
  const queueCount = document.getElementById("adminQueueCount");
  const refreshButtons = [document.getElementById("adminRefresh"), document.getElementById("adminApplicationsRefresh")];

  function showPage(page) {
    const titles = { overview:"Overview", applications:"Landlord applications", subscriptions:"Landlord subscriptions", referrals:"Referral offers", access:"Users & access", audit:"Audit trail", "ai-workforce":"AI Workforce", boardroom:"Boardroom", "meeting-minutes":"Meeting minutes" };
    portal.querySelectorAll(".admin-page").forEach(section => section.classList.toggle("active", section.id === "adminPage-" + page));
    portal.querySelectorAll("[data-admin-page]").forEach(button => button.classList.toggle("active", button.classList.contains("admin-nav-item") && button.dataset.adminPage === page));
    document.getElementById("adminCrumb").textContent = titles[page] || "Overview";
  }
  portal.querySelectorAll("[data-admin-page]").forEach(button => {
    button.onclick = () => showPage(button.dataset.adminPage);
  });

  function dateLabel(value) {
    if (!value) return "Date not provided";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Date not available";
    return new Intl.DateTimeFormat("en-KE",{day:"numeric",month:"short",year:"numeric"}).format(date);
  }
  function remainingLabel(value) {
    if (!value) return "Review due within 24 hours";
    const due = new Date(value).getTime();
    if (!Number.isFinite(due)) return "Review due within 24 hours";
    const hours = Math.ceil((due - Date.now()) / 3600000);
    if (hours < 0) return "Past review target";
    if (hours === 0) return "Due within an hour";
    return "Target in " + hours + "h";
  }
  function makeText(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = value || "";
    return node;
  }
  function render() {
    const query = (search?.value || "").trim().toLowerCase();
    const filtered = applications.filter(item => [item.full_name,item.email,item.location,item.phone].join(" ").toLowerCase().includes(query));
    navPending.textContent = String(applications.length);
    pendingMetric.textContent = String(applications.length);
    queueCount.textContent = applications.length + " pending";
    list.replaceChildren();
    overviewList.replaceChildren();

    if (!filtered.length) {
      const empty = makeText("div","admin-empty-state",query ? "No applications match your search." : "You're all caught up. There are no pending landlord applications.");
      list.append(empty);
    } else {
      filtered.forEach(application => {
        const card = document.createElement("article");
        card.className = "admin-application-card";
        const top = document.createElement("div");
        top.className = "admin-application-top";
        const identity = document.createElement("div");
        identity.className = "admin-applicant-identity";
        const initials = makeText("span","admin-applicant-avatar",(application.full_name || "NA").split(/\s+/).slice(0,2).map(part => part[0] || "").join("").toUpperCase());
        const identityCopy = document.createElement("div");
        identityCopy.append(makeText("h4","",application.full_name || "Applicant"),makeText("p","",application.email || "Email not provided"));
        identity.append(initials,identityCopy);
        const status = makeText("span","admin-status-pending","Pending review");
        top.append(identity,status);
        const details = document.createElement("div");
        details.className = "admin-applicant-details";
        [["PHONE",application.phone || "Not provided"],["LOCATION",application.location || "Not provided"],["PORTFOLIO",application.property_portfolio || "Not provided"],["SUBMITTED",dateLabel(application.created_at)]].forEach(([label,value]) => {
          const item = document.createElement("div");
          item.append(makeText("small","",label),makeText("b","",value));
          details.append(item);
        });
        card.append(top,details);
        if (application.message) card.append(makeText("p","admin-applicant-message",application.message));
        const bottom = document.createElement("div");
        bottom.className = "admin-application-bottom";
        bottom.append(makeText("span","admin-due-label","◷ " + remainingLabel(application.due_at)));
        const actions = document.createElement("div");
        actions.className = "admin-application-actions";
        const reject = makeText("button","admin-reject-button","Decline");
        reject.type = "button";
        const approve = makeText("button","admin-approve-button","Approve landlord");
        approve.type = "button";
        reject.addEventListener("click",() => review(application,"rejected",reject,approve));
        approve.addEventListener("click",() => review(application,"approved",approve,reject));
        actions.append(reject,approve);
        bottom.append(actions);
        card.append(bottom);
        list.append(card);
      });
    }

    const overviewItems = filtered.slice(0,3);
    if (!overviewItems.length) {
      overviewList.append(makeText("div","admin-empty-state compact","No applications are waiting for review."));
    } else {
      overviewItems.forEach(application => {
        const row = document.createElement("div");
        row.className = "admin-mini-row";
        const copy = document.createElement("div");
        copy.append(makeText("b","",application.full_name || "Applicant"),makeText("small","",[application.location || "Location not provided",dateLabel(application.created_at)].join(" · ")));
        row.append(copy,makeText("span","admin-mini-status","Pending"));
        overviewList.append(row);
      });
    }
  }

  async function review(application,status,button,otherButton) {
    const action = status === "approved" ? "approve this landlord application" : "decline this landlord application";
    if (!window.confirm("Are you sure you want to " + action + " for " + (application.full_name || "this applicant") + "?")) return;
    let reviewNotes = "";
    if (status === "rejected") {
      reviewNotes = window.prompt("Optional note explaining the decision (leave blank to skip):") || "";
    }
    button.disabled = true;
    otherButton.disabled = true;
    const original = button.textContent;
    button.textContent = status === "approved" ? "Approving…" : "Declining…";
    try {
      const response = await fetch("/api/admin-applications",{
        method:"PATCH",
        headers:{"Content-Type":"application/json",Authorization:"Bearer " + token},
        body:JSON.stringify({applicationId:application.id,status,reviewNotes})
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "The application decision could not be saved.");
      applications = applications.filter(item => item.id !== application.id);
      render();
      window.alert(status === "approved" ? "Landlord approved. Their landlord role is now active." : "Application declined. The decision has been recorded.");
    } catch (error) {
      button.disabled = false;
      otherButton.disabled = false;
      button.textContent = original;
      window.alert(error.message || "Could not save the application decision.");
    }
  }

  async function refresh() {
    refreshButtons.forEach(button => { if (button) { button.disabled = true; button.classList.add("is-refreshing"); } });
    list.replaceChildren(makeText("div","admin-loading","Loading landlord applications…"));
    try {
      const response = await fetch("/api/admin-applications",{headers:{Authorization:"Bearer " + token}});
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not load landlord applications.");
      applications = Array.isArray(data.applications) ? data.applications : [];
      render();
    } catch (error) {
      list.replaceChildren(makeText("div","admin-empty-state admin-error-state",error.message || "Applications could not be loaded."));
      overviewList.replaceChildren(makeText("div","admin-empty-state compact","Could not load the review queue."));
      pendingMetric.textContent = "—";
      queueCount.textContent = "Unavailable";
    } finally {
      refreshButtons.forEach(button => { if (button) { button.disabled = false; button.classList.remove("is-refreshing"); } });
    }
  }
  refreshButtons.forEach(button => { if (button) button.onclick = refresh; });
  if (search) search.oninput = render;
  document.getElementById("adminSignOut").onclick = async () => {
    await auth.signOut();
    portal.hidden = true;
    document.body.classList.remove("admin-active");
    document.body.classList.add("auth-locked");
    gate.hidden = false;
    accountStatus.hidden = true;
    signInForm.hidden = false;
    registerForm.hidden = true;
    verifyForm.hidden = true;
    document.querySelector(".auth-switch").hidden = false;
    showMessage("You have signed out.",true);
  };

  const landlordList = document.getElementById("adminLandlordList");
  const landlordSearch = document.getElementById("adminLandlordSearch");
  const landlordRefresh = document.getElementById("adminLandlordsRefresh");
  let landlords = [];
  const money = amount => "KSh " + Number(amount || 0).toLocaleString("en-KE",{maximumFractionDigits:0});
  function renderLandlords() {
    const term = (landlordSearch?.value || "").trim().toLowerCase();
    const rows = landlords.filter(item => [item.full_name,item.email,item.phone].join(" ").toLowerCase().includes(term));
    landlordList.replaceChildren();
    if (!rows.length) {
      landlordList.append(makeText("div","admin-empty-state",landlords.length ? "No landlords match your search." : "No approved landlord accounts or registered property units were found."));
      return;
    }
    rows.forEach(item => {
      const card = document.createElement("article");
      card.className = "admin-landlord-card";
      const head = document.createElement("div");
      head.className = "admin-landlord-head";
      const identity = document.createElement("div");
      identity.className = "admin-applicant-identity";
      identity.append(makeText("span","admin-applicant-avatar",(item.full_name || "L").split(/\s+/).slice(0,2).map(part => part[0] || "").join("").toUpperCase()));
      const copy = document.createElement("div");
      copy.append(makeText("h4","",item.full_name || "Landlord"),makeText("p","",item.email || "No email supplied"));
      identity.append(copy);
      head.append(identity,makeText("span","admin-landlord-state",item.subscription_status === "active" ? "Paid · active" : item.subscription_status === "trialing" ? "Free trial" : "Payment due"));
      const details = document.createElement("div");
      details.className = "admin-applicant-details admin-landlord-details";
      [["PHONE",item.phone || "Not provided"],["PROPERTIES",String(item.property_count || 0)],["RENTAL UNITS",String(item.unit_count || 0)],["MONTHLY SUBSCRIPTION",money((item.unit_count || 0) * 100)],["ACCESS ENDS",dateLabel(item.paid_through || item.trial_ends_at)]].forEach(([label,value]) => {
        const cell = document.createElement("div");
        cell.append(makeText("small","",label),makeText("b","",value));
        details.append(cell);
      });
      const foot = document.createElement("div");
      foot.className = "admin-landlord-foot";
      const formula = makeText("span","",String(item.unit_count || 0)+" units × KSh 100 = "+money((item.unit_count || 0)*100)+" / month");
      const invoice = makeText("button","admin-invoice-button","Prepare invoice ↗");
      invoice.type = "button";
      invoice.onclick = () => {
        const subject = "Nova monthly subscription invoice";
        const body = "Hello "+(item.full_name || "Landlord")+",%0D%0A%0D%0AYour Nova Real Estate Manager subscription notice:%0D%0AAccess status: "+(item.subscription_status || "unknown")+"%0D%0AAccess through: "+dateLabel(item.paid_through || item.trial_ends_at)+"%0D%0ARegistered properties: "+(item.property_count || 0)+"%0D%0ARental units: "+(item.unit_count || 0)+"%0D%0ARate: KSh 100 per unit per month%0D%0AMonthly amount: "+money((item.unit_count || 0)*100)+"%0D%0A%0D%0APlease contact Nova if you have questions.";
        if (!item.email) { window.alert("This landlord has no email address recorded."); return; }
        window.location.href = "mailto:"+encodeURIComponent(item.email)+"?subject="+encodeURIComponent(subject)+"&body="+body;
      };
      foot.append(formula,invoice);
      card.append(head,details,foot);
      landlordList.append(card);
    });
  }
  async function refreshLandlords() {
    landlordRefresh.disabled = true;
    landlordList.replaceChildren(makeText("div","admin-loading","Loading landlord records…"));
    try {
      const response = await fetch("/api/subscriptions",{headers:{Authorization:"Bearer "+token}});
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not load landlord records.");
      landlords = Array.isArray(data.landlords) ? data.landlords : [];
      const totals = landlords.reduce((sum,item) => ({properties:sum.properties+Number(item.property_count||0),units:sum.units+Number(item.unit_count||0)}),{properties:0,units:0});
      document.getElementById("adminLandlordCount").textContent = landlords.length.toLocaleString("en-KE");
      document.getElementById("adminPropertyCount").textContent = totals.properties.toLocaleString("en-KE");
      document.getElementById("adminUnitCount").textContent = totals.units.toLocaleString("en-KE");
      document.getElementById("adminMonthlyTotal").textContent = money(totals.units*100);
      renderLandlords();
      renderPaymentReviews(Array.isArray(data.submissions) ? data.submissions : []);
    } catch(error) {
      landlordList.replaceChildren(makeText("div","admin-empty-state admin-error-state",error.message || "Landlord records could not be loaded."));
    } finally { landlordRefresh.disabled = false; }
  }
  function renderPaymentReviews(submissions) {
    const target = document.getElementById("adminPaymentReviewList");
    const count = document.getElementById("adminPaymentReviewCount");
    if (!target) return;
    count.textContent = submissions.length + " pending";
    target.replaceChildren();
    if (!submissions.length) {
      target.append(makeText("div","admin-empty-state","No bank deposit submissions are waiting for approval."));
      return;
    }
    submissions.forEach(item => {
      const card = document.createElement("article");
      card.className = "admin-payment-review-card";
      const details = document.createElement("div");
      details.className = "admin-payment-review-details";
      details.append(
        makeText("h4","",item.full_name || "Landlord"),
        makeText("p","",item.email || "No email"),
        makeText("p","", "Phone: " + (item.phone || "Not provided")),
        makeText("p","", "Amount: " + money(item.amount_kes) + " · Reference: " + item.transaction_reference),
        makeText("p","", "Deposit date: " + dateLabel(item.deposit_date) + " · Submitted: " + dateLabel(item.created_at))
      );
      const proof = document.createElement("img");
      proof.className = "admin-payment-proof";
      proof.src = item.proof_data_url;
      proof.alt = "Bank deposit screenshot submitted by " + (item.full_name || "landlord");
      proof.loading = "lazy";
      const actions = document.createElement("div");
      actions.className = "admin-payment-review-actions";
      ["approved","rejected"].forEach(status => {
        const button = makeText("button",status==="approved"?"admin-approve-button":"admin-reject-button",status==="approved"?"Approve payment":"Reject payment");
        button.type = "button";
        button.onclick = async () => {
          const note = status==="rejected" ? (window.prompt("Reason for rejecting this deposit (optional):") || "") : "";
          if (!window.confirm("Confirm " + status + " for " + item.full_name + "'s subscription payment?")) return;
          button.disabled = true;
          try {
            const result = await fetch("/api/subscriptions",{method:"PATCH",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({submissionId:item.id,status,adminNote:note})});
            const payload = await result.json().catch(()=>({}));
            if (!result.ok) throw new Error(payload.error || "Could not review this payment.");
            await refreshLandlords();
            window.alert(status==="approved"?"Payment approved. One month has been added to the landlord subscription.":"Payment rejected. The landlord can submit a corrected deposit.");
          } catch(error) { button.disabled=false; window.alert(error.message); }
        };
        actions.append(button);
      });
      card.append(details,proof,actions);
      target.append(card);
    });
  }
  if (landlordRefresh) landlordRefresh.onclick = refreshLandlords;
  if (landlordSearch) landlordSearch.oninput = renderLandlords;
  const referralForm = document.getElementById("adminReferralForm");
  const referralList = document.getElementById("adminReferralList");
  const referralMessage = document.getElementById("adminReferralMessage");
  async function refreshReferralOffers() {
    if (!referralList) return;
    referralList.replaceChildren(makeText("div","admin-loading","Loading referral offers…"));
    try {
      const response = await fetch("/api/referral-offers",{headers:{Authorization:"Bearer "+token}});
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not load referral offers.");
      referralList.replaceChildren();
      const offers = Array.isArray(data.offers) ? data.offers : [];
      if (!offers.length) {
        referralList.append(makeText("div","admin-empty-state","No referral offers have been created yet."));
        return;
      }
      offers.forEach(offer => {
        const card = document.createElement("article");
        card.className = "admin-referral-row";
        const copy = document.createElement("div");
        copy.className = "admin-referral-row-copy";
        copy.append(
          makeText("h4","",offer.title),
          makeText("p","",offer.details),
          makeText("span","admin-referral-code",offer.coupon_code),
          makeText("small","",offer.reward_text+" · Expires "+dateLabel(offer.expires_at))
        );
        const actions = document.createElement("div");
        actions.className = "admin-referral-row-actions";
        const status = makeText("span",offer.is_active?"admin-landlord-state":"admin-referral-paused",offer.is_active?"Active":"Paused");
        const toggle = makeText("button","admin-outline-button",offer.is_active?"Pause offer":"Activate offer");
        toggle.type = "button";
        toggle.onclick = async () => {
          toggle.disabled = true;
          try {
            const result = await fetch("/api/referral-offers",{method:"PATCH",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({id:offer.id,isActive:!offer.is_active})});
            const payload = await result.json().catch(() => ({}));
            if (!result.ok) throw new Error(payload.error || "Could not update this offer.");
            await refreshReferralOffers();
          } catch (error) {
            toggle.disabled = false;
            window.alert(error.message);
          }
        };
        actions.append(status,toggle);
        card.append(copy,actions);
        referralList.append(card);
      });
    } catch (error) {
      referralList.replaceChildren(makeText("div","admin-empty-state admin-error-state",error.message || "Could not load referral offers."));
    }
  }
  if (referralForm) {
    const expiryInput = referralForm.querySelector('[name="expiresAt"]');
    if (expiryInput) expiryInput.min = new Date(Date.now()+86400000).toISOString().slice(0,10);
    referralForm.addEventListener("submit",async event => {
      event.preventDefault();
      const submit = referralForm.querySelector('button[type="submit"]');
      const values = Object.fromEntries(new FormData(referralForm).entries());
      submit.disabled = true;
      submit.textContent = "Publishing…";
      if (referralMessage) referralMessage.textContent = "";
      try {
        const response = await fetch("/api/referral-offers",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify(values)});
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Could not publish referral offer.");
        referralForm.reset();
        if (expiryInput) expiryInput.min = new Date(Date.now()+86400000).toISOString().slice(0,10);
        if (referralMessage) referralMessage.textContent = "Referral offer published. It is now visible on the regular-user page while active and within its dates.";
        await refreshReferralOffers();
      } catch (error) {
        if (referralMessage) referralMessage.textContent = error.message || "Could not publish referral offer.";
      } finally {
        submit.disabled = false;
        submit.textContent = "Publish referral offer";
      }
    });
  }
  const referralRefresh = document.getElementById("adminReferralRefresh");
  if (referralRefresh) referralRefresh.onclick = refreshReferralOffers;

  let aiwPollTimer = null;
  async function runAiWorkforceTask(taskId, button) {
    button.disabled = true;
    button.textContent = "Starting…";
    const feedback = document.getElementById("aiwTaskMessage");
    try {
      const response = await fetch("/api/ai-workforce-run", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ taskId }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "The agent could not start this task.");
      if (feedback) feedback.textContent = data.agent + " started the task. Status: " + data.status.replaceAll("_", " ") + ".";
      await refreshAiWorkforce();
    } catch (error) {
      if (feedback) feedback.textContent = error.message || "Could not start the task.";
      button.disabled = false;
      button.textContent = "Retry task";
    }
  }

  async function refreshAiWorkforce() {
    const button=document.getElementById("aiWorkforceRefresh");
    if(button){button.disabled=true;button.textContent="Refreshing…";}
    try {
      const response=await fetch("/api/ai-workforce",{headers:{Authorization:"Bearer "+token},cache:"no-store"});
      const data=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(data.error || "Could not load the AI workforce.");
      const w=data.workforce||{}, summary=w.summary||{};
      document.getElementById("aiwAgentCount").textContent=Number(summary.total_agents||w.agents?.length||0).toLocaleString("en-KE");
      document.getElementById("aiwTaskCount").textContent=Number(summary.open_tasks||0).toLocaleString("en-KE");
      document.getElementById("aiwApprovalCount").textContent=Number(summary.pending_approvals||0).toLocaleString("en-KE");
      document.getElementById("aiwIncidentCount").textContent=Number(summary.open_incidents||0).toLocaleString("en-KE");
      const deptNames={executive:"Executive",sales:"Sales",customer_success:"Customer success",marketing:"Marketing",product:"Product",engineering:"Engineering"};
      const make=(tag,cls,value)=>{const n=document.createElement(tag);if(cls)n.className=cls;n.textContent=value==null?"":String(value);return n;};
      const render=(id,rows,empty,build)=>{const host=document.getElementById(id);host.replaceChildren();if(!rows?.length){host.append(make("div","admin-empty-state",empty));return;}rows.forEach(row=>host.append(build(row)));};
      const select=document.getElementById("aiwAgentSelect"), department=document.querySelector("#aiwTaskForm select[name='department']");
      const selected=select.value;select.replaceChildren(new Option("Department queue",""));
      (w.agents||[]).forEach(agent=>{const o=new Option(agent.name+" · "+(deptNames[agent.department]||agent.department),agent.id);o.dataset.department=agent.department;select.append(o);});
      liveAgents=w.agents||[];const liveChoice=liveAgentSelect.value;liveAgentSelect.replaceChildren(new Option("Choose an agent",""));liveAgents.forEach(agent=>liveAgentSelect.append(new Option(agent.name+" · "+agent.title,agent.id)));liveAgentSelect.value=liveChoice;
      const videoGrid=document.getElementById("aiwVideoGrid");
      if(videoGrid){
        videoGrid.querySelectorAll("[data-agent-id]").forEach(tile=>tile.remove());
        liveAgents.forEach(agent=>{
          const tile=document.createElement("button");tile.type="button";tile.className="aiw-video-tile";tile.dataset.agentId=agent.id;tile.setAttribute("aria-label","Select "+agent.name+" for the speaking floor");
          const initials=agent.name.split(" ").map(part=>part[0]).slice(0,2).join("").toUpperCase();
          const avatar=document.createElement("span");avatar.className="aiw-video-avatar";avatar.textContent=initials;
          const caption=document.createElement("span");caption.className="aiw-video-caption";
          const name=document.createElement("strong");name.textContent=agent.name;
          const role=document.createElement("span");role.textContent=agent.title+" · "+String(agent.status||"registered").replaceAll("_"," ");
          caption.append(name,role);const mic=document.createElement("span");mic.className="aiw-video-mic";mic.textContent="READY";
          tile.append(avatar,caption,mic);tile.addEventListener("click",()=>{liveAgentSelect.value=agent.id;liveAgentSelect.dispatchEvent(new Event("change"));});
          videoGrid.append(tile);
        });
        const count=videoGrid.querySelectorAll("[data-agent-id]").length+1;
        document.getElementById("aiwRoomParticipantCount").textContent=count+" participant"+(count===1?"":"s")+" available";
      }
      select.value=selected;
      const filter=()=>{[...select.options].forEach((o,i)=>{if(i)o.hidden=o.dataset.department!==department.value;});if(select.selectedOptions[0]?.hidden)select.value="";};
      department.onchange=filter;filter();
      const portraitSlots={"chief-operations":0,"analytics":1,"finance":3,"backend-engineer":2,"frontend-engineer":4,"database-engineer":5,"devops":6,"qa-engineer":7,"security-reviewer":8,"product-innovation":10,"content-manager":9,"media-manager":12,"seo-competitor":13,"property-research":11,"sales-outreach":16,"customer-success":15,"customer-relations":14};render("aiwAgents",w.agents,"No agents registered.",agent=>{const card=make("article","aiw-agent-card");const top=make("div","aiw-agent-top",agent.department);top.append(make("span","aiw-status",agent.status));const initials=agent.name.split(/\s+/).map(part=>part[0]).slice(0,2).join("").toUpperCase();const mark=make("div","aiw-agent-mark",initials);mark.setAttribute("aria-hidden","true");const portrait=make("div","aiw-agent-photo");portrait.setAttribute("role","img");portrait.setAttribute("aria-label",agent.name+" profile portrait");const slot=portraitSlots[agent.id];if(Number.isInteger(slot)){const col=slot%5,row=Math.floor(slot/5);portrait.style.backgroundImage="url(\"/assets/agent-portraits-grid.svg\")";portrait.style.backgroundSize="500% 400%";portrait.style.backgroundPosition=(col*25)+"% "+(row*100/3)+"%";}else{portrait.append(mark);}card.append(top,portrait,make("h4","",agent.name),make("p","",agent.title),make("small","",deptNames[agent.department]||agent.department));if(agent.description)card.append(make("p","aiw-agent-description",agent.description));const current=(w.tasks||[]).find(task=>task.assigned_agent_id===agent.id&&["in_progress","queued","awaiting_approval","blocked"].includes(task.status));card.append(make("small","aiw-agent-current",current?"Current assignment: "+current.title:"Current assignment: No active task"));const lastRun=(w.runs||[]).find(item=>item.agent_id===agent.id);card.append(make("small","aiw-agent-activity",lastRun?"Last activity: "+new Date(lastRun.completed_at||lastRun.started_at).toLocaleString("en-KE")+" · "+lastRun.status:"Last activity: No recorded run"));if(Array.isArray(agent.permissions)&&agent.permissions.length)card.append(make("small","aiw-agent-permissions","Capabilities / permissions: "+agent.permissions.join(", ")));return card;});
      render("aiwTasks",w.tasks,"No tasks have been created.",task=>{const card=make("article","aiw-row"),head=make("div","aiw-row-head");head.append(make("strong","",task.title),make("span","aiw-status",task.status.replaceAll("_"," ")));card.append(head,make("p","",task.description),make("small","",[deptNames[task.department],task.assigned_agent_name||"Department queue","Priority: "+task.priority,new Date(task.created_at).toLocaleString("en-KE")].join(" · ")));if(task.result_summary)card.append(make("p","aiw-result",task.result_summary));const activity=(w.events||[]).filter(item=>item.task_id===task.id).slice(0,5);if(activity.length){const timeline=make("div","aiw-task-timeline");timeline.append(make("strong","","Recent activity"));activity.forEach(item=>timeline.append(make("p","",new Date(item.created_at).toLocaleTimeString("en-KE",{hour:"2-digit",minute:"2-digit"})+" · "+item.message)));card.append(timeline);}if(task.status==="queued"){const run=make("button","aiw-run-button","Run task");run.type="button";run.addEventListener("click",()=>runAiWorkforceTask(task.id,run));card.append(run);}return card;});
      render("aiwApprovals",w.approvals,"No pending CEO approvals.",item=>{const card=make("article","aiw-row"),head=make("div","aiw-row-head");head.append(make("strong","",item.title),make("span","aiw-status warning",item.status));card.append(head,make("p","",item.rationale),make("small","",item.action_type+" · "+item.risk_level+" risk"));return card;});
      render("aiwIncidents",w.incidents,"No open incidents recorded.",item=>{const card=make("article","aiw-row"),head=make("div","aiw-row-head");head.append(make("strong","",item.title),make("span","aiw-status "+(["critical","high"].includes(item.severity)?"danger":"warning"),item.severity+" · "+item.status));card.append(head,make("p","",item.description),make("small","",item.affected_area||"Uncategorised"));return card;});
      const reportRows=[...(w.reports||[]).map(report=>({...report,recordType:"daily"})),...(w.runs||[]).map(run=>({...run,recordType:"agent"}))];
      render("aiwReports",reportRows,"No agent reports have been received yet.",report=>{const card=make("article","aiw-row aiw-report-row"),head=make("div","aiw-row-head");head.append(make("strong","",report.recordType==="daily"?"Daily report · "+dateLabel(report.report_date):(report.agent_name||"AI agent")+" · "+(report.task_title||"Agent work")),make("span","aiw-status",String(report.status||"received").replaceAll("_"," ")));card.append(head);const body=report.recordType==="daily"?(typeof report.report_content==="string"?report.report_content:JSON.stringify(report.report_content||{},null,2)):(report.output_summary||report.error_summary||"No written result was recorded.");card.append(make("pre","aiw-report-content",body));card.append(make("small","",report.recordType==="daily"?(report.generated_at?"Generated "+new Date(report.generated_at).toLocaleString("en-KE"):"Report date: "+dateLabel(report.report_date)):(report.completed_at?"Completed "+new Date(report.completed_at).toLocaleString("en-KE"):"Started "+new Date(report.started_at).toLocaleString("en-KE"))));return card;});
      // CEO briefing history is intentionally hidden while automated briefings are paused.
    } catch(error) {
      document.getElementById("aiwAgents").replaceChildren(Object.assign(document.createElement("div"),{className:"admin-empty-state admin-error-state",textContent:error.message||"Could not load workforce data."}));
    } finally {
      if(button){button.disabled=false;button.textContent="↻ Refresh";}
      const running=(document.querySelector("#aiwTasks .aiw-status") && [...document.querySelectorAll("#aiwTasks .aiw-row")].some(row=>row.querySelector(".aiw-status")?.textContent==="in progress"));
      if(running && !aiwPollTimer) aiwPollTimer=setInterval(()=>{refreshAiWorkforce();},5000);
      if(!running && aiwPollTimer){clearInterval(aiwPollTimer);aiwPollTimer=null;}
    }
  }
  let liveRoom=null,liveAgents=[],liveMeetingId=null,liveTranscriptItems=[],liveSpeakingAgent=null,liveMuted=false,speechRecognition=null,nativeSpeechUnavailable=false,isAgentSpeaking=false,cloudVoiceUnavailable=sessionStorage.getItem("novaBoardroomCloudVoiceUnavailable")==="1",liveInterimNode=null,liveAutoFloorTimer=null,lastChairSpeechAt=0,lastAutoDispatchedSpeechAt=0,liveTurnDispatching=false;
  const liveTranscript=document.getElementById("aiwLiveTranscript"),liveStatus=document.getElementById("aiwLiveStatus"),liveState=document.getElementById("aiwLiveState"),liveAgentSelect=document.getElementById("aiwLiveAgent");
  function meetingLine(speaker,text,speakerType="system",agentId=null){const p=document.createElement("p"),strong=document.createElement("strong");strong.textContent=speaker+": ";p.append(strong,document.createTextNode(text));liveTranscript.append(p);liveTranscript.scrollTop=liveTranscript.scrollHeight;liveTranscriptItems.push({speaker,text,speakerType,agentId});
    document.querySelectorAll("#aiwVideoGrid .aiw-video-tile").forEach(tile=>tile.classList.toggle("is-speaking",speakerType==="chairperson"?tile.id==="aiwChairpersonTile":(speakerType==="agent"&&tile.dataset.agentId===agentId)));
    const chairMic=document.getElementById("aiwChairpersonMic");if(chairMic)chairMic.textContent=liveMuted?"MIC MUTED":"MIC ON";
  }
  function selectedLiveAgent(){return liveAgents.find(agent=>agent.id===liveAgentSelect.value)||null;}
  function renderLiveInterim(text){
    if(!liveTranscript)return;
    const value=String(text||"").trim();
    if(!value){if(liveInterimNode){liveInterimNode.remove();liveInterimNode=null;}return;}
    if(!liveInterimNode){
      liveInterimNode=document.createElement("p");liveInterimNode.className="aiw-live-interim";
      const strong=document.createElement("strong");strong.textContent="Chairperson: ";
      const span=document.createElement("span");span.className="aiw-live-interim-text";
      liveInterimNode.append(strong,span);liveTranscript.append(liveInterimNode);
    }
    liveInterimNode.querySelector(".aiw-live-interim-text").textContent=value;
    liveTranscript.scrollTop=liveTranscript.scrollHeight;
  }
  function scheduleAutomaticAgentHandoff(recognition){
    if(liveAutoFloorTimer)clearTimeout(liveAutoFloorTimer);
    const speechAt=lastChairSpeechAt;
    if(!speechAt||speechAt<=lastAutoDispatchedSpeechAt)return;
    liveAutoFloorTimer=setTimeout(()=>{
      if(!liveMeetingId||liveMuted||isAgentSpeaking||liveTurnDispatching||speechRecognition!==recognition||lastChairSpeechAt!==speechAt)return;
      const floor=document.getElementById("aiwLiveFloor");
      if(!floor||floor.disabled)return;
      lastAutoDispatchedSpeechAt=speechAt;liveTurnDispatching=true;
      liveStatus.textContent="Speech captured. Sending your words to the selected executive…";
      floor.click();
    },450);
  }
  let voiceCaptureStream=null,voiceRecorder=null,voiceCaptureChunks=[],voiceCaptureStartPromise=null,activeAgentAudio=null,activeAgentAudioUrl=null,voiceActivityContext=null,voiceActivityAnalyser=null,voiceActivitySource=null,voiceActivityFrame=null,voiceActivityLastSoundAt=0,voiceActivityStartedAt=0,voiceActivityHasSpeech=false,voiceActivityDispatching=false;
  function stopVoiceActivityMonitor(){if(voiceActivityFrame)cancelAnimationFrame(voiceActivityFrame);voiceActivityFrame=null;voiceActivityDispatching=false;voiceActivityHasSpeech=false;if(voiceActivitySource){try{voiceActivitySource.disconnect();}catch{}voiceActivitySource=null;}if(voiceActivityContext){const context=voiceActivityContext;voiceActivityContext=null;voiceActivityAnalyser=null;context.close().catch(()=>{});}}
  async function startVoiceActivityMonitor(recorder){
    stopVoiceActivityMonitor();
    const AudioContextClass=window.AudioContext||window.webkitAudioContext;
    if(!AudioContextClass||!voiceCaptureStream)return;
    try{
      const context=new AudioContextClass();voiceActivityContext=context;
      if(context.state==="suspended")await context.resume();
      const source=context.createMediaStreamSource(voiceCaptureStream),analyser=context.createAnalyser();
      analyser.fftSize=512;source.connect(analyser);voiceActivitySource=source;voiceActivityAnalyser=analyser;
      const samples=new Uint8Array(analyser.fftSize);voiceActivityStartedAt=Date.now();voiceActivityLastSoundAt=0;
      const monitor=()=>{
        if(voiceRecorder!==recorder||recorder.state!=="recording"||voiceActivityAnalyser!==analyser)return;
        analyser.getByteTimeDomainData(samples);let energy=0;
        for(let i=0;i<samples.length;i++){const value=(samples[i]-128)/128;energy+=value*value;}
        const level=Math.sqrt(energy/samples.length),now=Date.now();
        if(level>0.022){voiceActivityHasSpeech=true;voiceActivityLastSoundAt=now;}
        if(voiceActivityHasSpeech&&now-voiceActivityLastSoundAt>1000&&now-voiceActivityStartedAt>1100&&!voiceActivityDispatching){
          voiceActivityDispatching=true;liveStatus.textContent="Speech detected. Transcribing and sending your words to the selected executive…";
          const floor=document.getElementById("aiwLiveFloor");
          if(floor&&!floor.disabled){floor.click();return;}
          voiceActivityDispatching=false;
        }
        voiceActivityFrame=requestAnimationFrame(monitor);
      };
      voiceActivityFrame=requestAnimationFrame(monitor);
    }catch(error){stopVoiceActivityMonitor();liveStatus.textContent="Microphone is recording. Automatic silence detection is unavailable in this browser; use Give Floor when you finish speaking.";}
  }
  function stopRecognition(){
    stopVoiceActivityMonitor();
    if(speechRecognition){const recognition=speechRecognition;speechRecognition=null;try{recognition.stop();}catch{}}
    if(voiceRecorder&&voiceRecorder.state!=="inactive"){
      const recorder=voiceRecorder;
      recorder.onstop=()=>{if(voiceRecorder===recorder){voiceCaptureChunks=[];voiceRecorder=null;}};
      try{recorder.stop();}catch{}
    }
  }
  async function startRecognition(){
    if(liveMuted||isAgentSpeaking||!liveMeetingId||speechRecognition)return;
    if(voiceRecorder&&voiceRecorder.state==="recording")return;
    const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(SpeechRecognition&&!nativeSpeechUnavailable){
      try{
        const recognition=new SpeechRecognition();
        recognition.lang="en-GB";recognition.continuous=true;recognition.interimResults=true;
        recognition.onresult=event=>{
          let interim="";
          for(let i=event.resultIndex;i<event.results.length;i++){
            const phrase=String(event.results[i][0]?.transcript||"").trim();
            if(event.results[i].isFinal&&phrase){
              renderLiveInterim("");
              meetingLine("Chairperson",phrase,"chairperson",null);
              lastChairSpeechAt=Date.now();
              scheduleAutomaticAgentHandoff(recognition);
            }else interim+=phrase+" ";
          }
          renderLiveInterim(interim);
          liveStatus.textContent=interim.trim()?"Live transcript: "+interim.trim():"Your speech is being transcribed live.";
        };
        recognition.onspeechstart=()=>{liveStatus.textContent="Listening. Your words will appear as you speak.";};
        recognition.onspeechend=()=>scheduleAutomaticAgentHandoff(recognition);
        recognition.onerror=event=>{
          if(["no-speech","aborted"].includes(event.error))return;
          if(speechRecognition===recognition){
            speechRecognition=null;nativeSpeechUnavailable=true;
            liveStatus.textContent="Live speech recognition is unavailable. Switching to microphone transcription…";
            if(liveMeetingId&&!liveMuted&&!isAgentSpeaking)startRecognition();
          }
        };
        recognition.onend=()=>{if(speechRecognition===recognition&&liveMeetingId&&!liveMuted&&!isAgentSpeaking){try{recognition.start();}catch{}}};
        speechRecognition=recognition;recognition.start();
        liveStatus.textContent="Listening. Your words will appear in the transcript as you speak.";
        return;
      }catch(error){speechRecognition=null;}
    }
    voiceCaptureStartPromise=(async()=>{
      if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw new Error("This browser cannot access microphone recording. Open the Boardroom in Chrome or another supported browser.");
      if(!voiceCaptureStream)voiceCaptureStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
      if(liveMuted||isAgentSpeaking||!liveMeetingId)return;
      const preferred=["audio/webm;codecs=opus","audio/webm","audio/mp4","audio/ogg;codecs=opus"];
      const mimeType=preferred.find(type=>MediaRecorder.isTypeSupported(type));
      const recorder=new MediaRecorder(voiceCaptureStream,mimeType?{mimeType}:undefined);
      voiceCaptureChunks=[];voiceRecorder=recorder;
      recorder.ondataavailable=event=>{if(event.data&&event.data.size)voiceCaptureChunks.push(event.data);};
      recorder.onerror=()=>{liveStatus.textContent="Microphone recording encountered an error. Check microphone permission and try again.";};
      recorder.start(500);liveStatus.textContent="Microphone recording fallback active. Speak normally; Nova will detect your pause, transcribe the recording and send it to the selected executive.";startVoiceActivityMonitor(recorder);
    })();
    try{await voiceCaptureStartPromise;}
    catch(error){liveStatus.textContent=error.message||"Could not start microphone recording. Check microphone permission.";voiceCaptureStartPromise=null;}
  }
  async function stopRecognitionAndFlush(){
    stopVoiceActivityMonitor();
    if(speechRecognition){
      const recognition=speechRecognition;speechRecognition=null;
      await new Promise(resolve=>{
        const finish=()=>resolve();recognition.onend=finish;
        window.setTimeout(finish,1200);
        try{recognition.stop();}catch{resolve();}
      });
      return;
    }
    if(voiceCaptureStartPromise)await voiceCaptureStartPromise;
    const recorder=voiceRecorder;if(!recorder||recorder.state==="inactive")return;
    const recordingStopped=new Promise(resolve=>{recorder.addEventListener("stop",resolve,{once:true});try{recorder.stop();}catch{resolve();}});
    await recordingStopped;if(voiceRecorder===recorder)voiceRecorder=null;
    const blob=new Blob(voiceCaptureChunks,{type:recorder.mimeType||"audio/webm"});voiceCaptureChunks=[];
    if(blob.size<1500)return;
    if(blob.size>2_800_000)throw new Error("That recording is too long to transcribe in one turn. Please speak in shorter sections.");
    const bytes=new Uint8Array(await blob.arrayBuffer());let binary="";
    for(let offset=0;offset<bytes.length;offset+=0x8000)binary+=String.fromCharCode(...bytes.subarray(offset,Math.min(offset+0x8000,bytes.length)));
    const response=await fetch("/api/ai-workforce-transcribe",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({audioBase64:btoa(binary),mimeType:blob.type||"audio/webm"})});
    const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"Could not transcribe your microphone recording.");
    const transcript=String(data.transcript||"").trim();if(transcript){meetingLine("Chairperson",transcript,"chairperson",null);lastChairSpeechAt=Date.now();}
  }
  function pcmToWav(pcmBytes,sampleRate){
    const buffer=new ArrayBuffer(44+pcmBytes.length),view=new DataView(buffer);
    const write=(offset,value)=>{for(let i=0;i<value.length;i++)view.setUint8(offset+i,value.charCodeAt(i));};
    write(0,"RIFF");view.setUint32(4,36+pcmBytes.length,true);write(8,"WAVE");write(12,"fmt ");view.setUint32(16,16,true);
    view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,sampleRate,true);view.setUint32(28,sampleRate*2,true);
    view.setUint16(32,2,true);view.setUint16(34,16,true);write(36,"data");view.setUint32(40,pcmBytes.length,true);
    new Uint8Array(buffer,44).set(pcmBytes);
    return new Blob([buffer],{type:"audio/wav"});
  }
  function speakBrowserReply(agent,reply){
    if(!("speechSynthesis" in window)||!("SpeechSynthesisUtterance" in window))return false;
    const genderByAgent={
      "customer-relations":"female","customer-success":"male","backend-engineer":"male",
      "frontend-engineer":"female","qa-engineer":"male","devops":"male",
      "database-engineer":"female","security-reviewer":"female","chief-operations":"female",
      "finance":"male","analytics":"male","media-manager":"male","content-manager":"female",
      "seo-competitor":"female","product-innovation":"male","sales-outreach":"male",
      "property-research":"female"
    };
    const gender=genderByAgent[agent.id]||"male";
    const voices=window.speechSynthesis.getVoices();
    const english=voices.filter(voice=>/^en([-_]|$)/i.test(voice.lang||""));
    const maleVoice=/\b(male|man|david|daniel|george|james|thomas|oliver|ryan|alex|mark|aaron|fred|lee|guy|tom)\b/i;
    const femaleVoice=/\b(female|woman|sarah|susan|samantha|victoria|karen|zira|hazel|catherine)\b/i;
    const selected=english.find(voice=>(gender==="male"?maleVoice:femaleVoice).test((voice.name||"")+" "+(voice.voiceURI||"")));
    if(!selected){
      liveStatus.textContent=gender==="male"
        ?"A masculine English voice is not available in this browser. Enable an English male voice in your device's text-to-speech settings, then retry."
        :"A feminine English voice is not available in this browser. Enable an English female voice in your device's text-to-speech settings, then retry.";
      return false;
    }
    const utterance=new SpeechSynthesisUtterance(reply);
    utterance.voice=selected;utterance.lang=selected.lang;utterance.rate=0.96;
    utterance.onend=()=>{isAgentSpeaking=false;if(!liveMuted)startRecognition();liveStatus.textContent="Your turn. Speak naturally; the selected executive will respond when you pause.";};
    utterance.onerror=()=>{isAgentSpeaking=false;if(!liveMuted)startRecognition();liveStatus.textContent="The assigned "+gender+" browser voice could not play. The written response remains in the transcript.";};
    window.speechSynthesis.cancel();window.speechSynthesis.speak(utterance);
    liveStatus.textContent=agent.name+" is speaking with the assigned "+gender+" voice.";
    return true;
  }
  async function speakAgentReply(agent,reply){
    isAgentSpeaking=true;
    stopRecognition();
    if(activeAgentAudio){activeAgentAudio.pause();activeAgentAudio=null;}
    if(activeAgentAudioUrl){URL.revokeObjectURL(activeAgentAudioUrl);activeAgentAudioUrl=null;}
    meetingLine(agent.name,reply,"agent",agent.id);
    if(speakBrowserReply(agent,reply))return;
    liveStatus.textContent=agent.name+" is preparing a voice response…";
    try{
      const response=await fetch("/api/ai-workforce-tts",{
        method:"POST",
        headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
        body:JSON.stringify({agentId:agent.id,text:reply})
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.error||"The executive voice could not be generated.");
      const audioBytes=Uint8Array.from(atob(data.audioBase64||""),character=>character.charCodeAt(0));
      if(!audioBytes.length)throw new Error("The executive voice service returned an empty recording.");
      const mimeType=String(data.mimeType||"audio/L16;rate=24000");
      const rate=Number(mimeType.match(/rate=(\d+)/i)?.[1]||24000);
      const audioBlob=/wav|mpeg|mp3|ogg/i.test(mimeType)
        ?new Blob([audioBytes],{type:mimeType.split(";")[0]})
        :pcmToWav(audioBytes,rate);
      activeAgentAudioUrl=URL.createObjectURL(audioBlob);
      const audio=new Audio(activeAgentAudioUrl);
      activeAgentAudio=audio;
      audio.onended=()=>{
        if(activeAgentAudioUrl)URL.revokeObjectURL(activeAgentAudioUrl);
        activeAgentAudioUrl=null;activeAgentAudio=null;isAgentSpeaking=false;
        if(!liveMuted)startRecognition();
        liveStatus.textContent="Your turn. Select an executive and give them the floor when ready.";
      };
      audio.onerror=()=>{
        isAgentSpeaking=false;liveStatus.textContent="The generated executive voice could not be played by this browser.";
        if(!liveMuted)startRecognition();
      };
      liveStatus.textContent=agent.name+" is speaking with the assigned "+(data.gender||"executive")+" voice.";
      await audio.play();
    }catch(error){
      cloudVoiceUnavailable=true;
      sessionStorage.setItem("novaBoardroomCloudVoiceUnavailable","1");
      if(speakBrowserReply(agent,reply))return;
      isAgentSpeaking=false;liveStatus.textContent=(error.message||"Could not play the executive voice.")+" The written response remains in the transcript.";
      if(!liveMuted)startRecognition();
    }
  }
  async function abortLiveMeeting(keepalive=false){if(!liveMeetingId)return;const meetingId=liveMeetingId;try{await fetch("/api/ai-workforce-meeting-abort",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({meetingId}),keepalive});}catch{}finally{liveMeetingId=null;}}
  function closeLiveMeeting(){
    if(liveAutoFloorTimer){clearTimeout(liveAutoFloorTimer);liveAutoFloorTimer=null;}renderLiveInterim("");stopRecognition();if(activeAgentAudio){activeAgentAudio.pause();activeAgentAudio=null;}if(activeAgentAudioUrl){URL.revokeObjectURL(activeAgentAudioUrl);activeAgentAudioUrl=null;}if(voiceCaptureStream){voiceCaptureStream.getTracks().forEach(track=>track.stop());voiceCaptureStream=null;}
    if(liveRoom){try{liveRoom.disconnect();}catch{}liveRoom=null;}
    document.getElementById("aiwLiveStart").disabled=false;document.getElementById("aiwLiveFloor").disabled=true;document.getElementById("aiwLiveInterrupt").disabled=true;document.getElementById("aiwLiveMute").disabled=true;document.getElementById("aiwLiveEnd").disabled=true;
    liveState.textContent="Ended";const chairMic=document.getElementById("aiwChairpersonMic");if(chairMic)chairMic.textContent="MIC OFF";liveStatus.textContent="Meeting ended. LiveKit room and microphone connection closed.";
  }
  document.getElementById("aiwLiveStart").onclick=async()=>{
    const start=document.getElementById("aiwLiveStart");start.disabled=true;liveStatus.textContent="Creating your secure LiveKit meeting room…";
    try{
      const roomModule=await import("https://esm.sh/livekit-client@2");const room=new roomModule.Room({adaptiveStream:true,dynacast:true});liveRoom=room;
      const meetingAgenda=document.getElementById("aiwLiveAgenda").value.trim();
      const response=await fetch("/api/ai-workforce-livekit-token",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({agenda:meetingAgenda})});
      const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"Could not create the LiveKit meeting room.");
      liveMeetingId=data.meetingId;liveTranscriptItems=[];lastChairSpeechAt=0;lastAutoDispatchedSpeechAt=0;liveTurnDispatching=false;renderLiveInterim("");liveTranscript.replaceChildren();
      await room.connect(data.url,data.token);await room.localParticipant.setMicrophoneEnabled(true);const chairMic=document.getElementById("aiwChairpersonMic");if(chairMic)chairMic.textContent="MIC ON";
      liveState.textContent="Connected";liveStatus.textContent="LiveKit room connected. Your microphone is active. Speak naturally; the selected executive responds automatically when you pause.";
      document.getElementById("aiwLiveFloor").disabled=false;document.getElementById("aiwLiveInterrupt").disabled=false;document.getElementById("aiwLiveMute").disabled=false;document.getElementById("aiwLiveEnd").disabled=false;
      await startRecognition();
    }catch(error){await abortLiveMeeting();closeLiveMeeting();liveState.textContent="Not started";liveStatus.textContent=error.message||"Could not start the LiveKit meeting.";}
  };
  document.getElementById("aiwLiveFloor").onclick=async()=>{
    if(liveTurnDispatching&&document.getElementById("aiwLiveFloor").disabled)return;
    const agent=selectedLiveAgent();if(!agent){liveStatus.textContent="Choose an executive first.";return;}
    liveTurnDispatching=true;
    const button=document.getElementById("aiwLiveFloor");button.disabled=true;liveSpeakingAgent=agent;
    document.getElementById("aiwMeetingAvatar").textContent=agent.name.split(/\s+/).map(part=>part[0]).slice(0,2).join("").toUpperCase();
    document.getElementById("aiwMeetingLabel").textContent="Floor assigned · "+agent.title;document.getElementById("aiwMeetingName").textContent=agent.name;document.getElementById("aiwMeetingIntro").textContent=agent.name+" is preparing a response. You remain in control.";
    try{
      await stopRecognitionAndFlush();
      const agenda=document.getElementById("aiwLiveAgenda").value.trim();
      const recent=liveTranscriptItems.slice(-10).map(item=>item.speaker+": "+item.text).join("\n");
      const latestChairpersonMessage=[...liveTranscriptItems].reverse().find(item=>item.speakerType==="chairperson"&&item.text.trim());
      if(!latestChairpersonMessage){
        speakAgentReply(agent,"My apologies, Chairperson. I didn't catch that. Could you please repeat your point?");
        liveStatus.textContent="The executive is asking you to repeat your point.";
        return;
        return;
      }
      const prompt=[
        agenda?"MEETING AGENDA (background only): "+agenda:"",
        recent?"MEETING CONVERSATION SO FAR:\n"+recent:"",
        "CHAIRPERSON'S LATEST CONTRIBUTION (answer this directly):\n"+latestChairpersonMessage.text,
        "Use your professional judgement and the conversation context. Agree or respectfully disagree with reasons. Do not greet the Chairperson unless they greeted you, and do not give a generic role introduction."
      ].filter(Boolean).join("\n\n");
      const response=await fetch("/api/ai-workforce-gemini-turn",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({agentId:agent.id,prompt})});
      const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"Gemini could not prepare the executive response.");
      speakAgentReply(agent,data.reply);
    }catch(error){liveStatus.textContent=error.message||"Could not get the executive response.";if(!liveMuted)startRecognition();}
    finally{button.disabled=false;liveTurnDispatching=false;}
  };
  liveAgentSelect.onchange=()=>{const agent=selectedLiveAgent();if(agent){document.getElementById("aiwMeetingAvatar").textContent=agent.name.split(/\s+/).map(part=>part[0]).slice(0,2).join("").toUpperCase();document.getElementById("aiwMeetingLabel").textContent="Selected executive";document.getElementById("aiwMeetingName").textContent=agent.name;document.getElementById("aiwMeetingIntro").textContent=agent.title+" · "+agent.department;}};
  document.getElementById("aiwSendChairpersonText").onclick=()=>{
    const field=document.getElementById("aiwChairpersonText"),message=field.value.trim();
    if(!liveMeetingId){liveStatus.textContent="Start the live meeting before adding a Chairperson contribution.";return;}
    if(!message){liveStatus.textContent="Enter your contribution first.";return;}
    meetingLine("Chairperson",message,"chairperson",null);field.value="";liveStatus.textContent="Your message is in the transcript. Select an executive and give them the floor.";
  };
  document.getElementById("aiwChairpersonText").addEventListener("keydown",event=>{if(event.key==="Enter"&&!event.shiftKey){event.preventDefault();document.getElementById("aiwSendChairpersonText").click();}});

  document.getElementById("aiwLiveMute").onclick=async()=>{
    if(!liveRoom)return;liveMuted=!liveMuted;try{await liveRoom.localParticipant.setMicrophoneEnabled(!liveMuted);}catch(error){liveMuted=!liveMuted;liveStatus.textContent=error.message||"Could not change microphone state.";return;}
    if(liveMuted)stopRecognition();else startRecognition();
    document.getElementById("aiwLiveMute").textContent=liveMuted?"Unmute microphone":"Mute microphone";liveStatus.textContent=liveMuted?"Microphone muted.":"Microphone active.";const chairMic=document.getElementById("aiwChairpersonMic");if(chairMic)chairMic.textContent=liveMuted?"MIC MUTED":"MIC ON";
  };
  async function endLiveMeeting(){
    const end=document.getElementById("aiwLiveEnd");end.disabled=true;liveStatus.textContent="Finishing voice transcription and saving meeting minutes…";
    try{
      if(liveMeetingId){
        if(!liveMuted)await stopRecognitionAndFlush();
        const response=await fetch("/api/ai-workforce-meeting-save",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({meetingId:liveMeetingId,transcript:liveTranscriptItems})});
        const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"Meeting ended, but minutes could not be saved.");
        const panel=document.getElementById("aiwMinutesPanel"),host=document.getElementById("aiwMinutesContent"),minutes=data.minutes||{};host.replaceChildren();
        const add=(title,value)=>{const section=document.createElement("section"),h=document.createElement("h4"),p=document.createElement("p");h.textContent=title;p.textContent=Array.isArray(value)?(value.length?value.join("\n"):"None recorded"):(value||"None recorded");section.append(h,p);host.append(section);};
        add("Summary",minutes.summary);add("Key points",minutes.key_points);add("Decisions",minutes.decisions);
        const tasks=Array.isArray(minutes.action_items)?minutes.action_items.map(item=>[item.task||"Action",item.owner?"Owner: "+item.owner:"Owner: not assigned",item.deadline?"Deadline: "+item.deadline:"Deadline: not specified"].join(" · ")):[];
        add("Action items",tasks);add("Open questions",minutes.open_questions);panel.hidden=false;
        liveStatus.textContent=data.minutesGenerated?"Meeting saved and AI minutes generated. "+data.transcriptTurns+" transcript turns recorded.":"Transcript saved, but AI minutes were not generated. "+(data.minutesError||"Please review the minutes panel.")+" Transcript turns: "+data.transcriptTurns;
      }else liveStatus.textContent="Meeting closed. No session record was available to save.";
    }catch(error){await abortLiveMeeting();liveStatus.textContent=error.message||"Could not save meeting minutes.";}
    closeLiveMeeting();liveMeetingId=null;
  }
  document.getElementById("aiwLiveInterrupt").onclick=()=>{
    if(!isAgentSpeaking){liveStatus.textContent="No executive is currently speaking.";return;}
    if(activeAgentAudio){activeAgentAudio.pause();activeAgentAudio=null;}if(activeAgentAudioUrl){URL.revokeObjectURL(activeAgentAudioUrl);activeAgentAudioUrl=null;}
    isAgentSpeaking=false;liveSpeakingAgent=null;
    if(!liveMuted)startRecognition();
    liveStatus.textContent="Executive interrupted by the Chairperson. The floor is yours.";
    document.getElementById("aiwMeetingLabel").textContent="Chairperson has the floor";
    document.getElementById("aiwMeetingName").textContent="Chairperson";
    document.getElementById("aiwMeetingIntro").textContent="You may continue the discussion or redirect the executive.";
  };
  document.getElementById("aiwLiveEnd").onclick=endLiveMeeting;
  async function refreshMeetingMinutes(){
    const host=document.getElementById("aiwMeetingHistory");if(!host)return;
    host.replaceChildren(Object.assign(document.createElement("div"),{className:"admin-loading",textContent:"Loading saved meeting minutes…"}));
    try{
      const response=await fetch("/api/ai-workforce-meetings",{headers:{Authorization:"Bearer "+token},cache:"no-store"});
      const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"Could not load meeting history.");
      host.replaceChildren();const meetings=data.meetings||[];
      if(!meetings.length){host.append(Object.assign(document.createElement("div"),{className:"admin-empty-state",textContent:"No completed meetings have been saved yet."}));return;}
      meetings.forEach(meeting=>{
        const card=document.createElement("article");card.className="aiw-row aiw-meeting-record";
        const heading=document.createElement("div");heading.className="aiw-row-head";
        const title=document.createElement("strong");title.textContent="Meeting held · "+dateLabel(meeting.ended_at||meeting.started_at);
        const status=document.createElement("span");status.className="aiw-status";status.textContent="Saved";heading.append(title,status);
        const agenda=document.createElement("p");agenda.className="aiw-meeting-agenda";agenda.textContent="Agenda: "+(meeting.title||"Nova AI Boardroom Meeting");
        const minutes=meeting.minutes||{};const summary=document.createElement("p");summary.textContent=minutes.summary||"No summary was generated for this meeting.";
        card.append(heading,agenda,summary);
        const detail=document.createElement("pre");detail.className="aiw-report-content";
        const actionItems=Array.isArray(minutes.action_items)?minutes.action_items:[];
        detail.textContent=[
          "MEETING: "+(meeting.title||"Nova AI Boardroom Meeting"),
          "HELD: "+(meeting.started_at?new Date(meeting.started_at).toLocaleString("en-KE"):"Unknown"),
          "ENDED: "+(meeting.ended_at?new Date(meeting.ended_at).toLocaleString("en-KE"):"Unknown"),
          "", "SUMMARY",minutes.summary||"None recorded", "", "KEY POINTS",...(minutes.key_points||[]), "", "DECISIONS",...(minutes.decisions||[]), "", "ACTION ITEMS",...actionItems.map(item=>[item.task||"Action",item.owner?"Owner: "+item.owner:"Owner: not assigned",item.deadline?"Deadline: "+item.deadline:"Deadline: not specified"].join(" · ")), "", "OPEN QUESTIONS",...(minutes.open_questions||[]), "", "TRANSCRIPT",...(meeting.transcript||[]).map(item=>(item.speaker||"Participant")+": "+(item.text||""))
        ].join("\n");
        const controls=document.createElement("div");controls.className="aiw-meeting-actions";
        const download=document.createElement("button");download.type="button";download.className="aiw-run-button";download.textContent="Download minutes";download.addEventListener("click",()=>{const blob=new Blob([detail.textContent],{type:"text/plain;charset=utf-8"});const url=URL.createObjectURL(blob);const link=document.createElement("a");link.href=url;link.download="nova-meeting-minutes-"+String(meeting.id).slice(0,8)+".txt";link.click();URL.revokeObjectURL(url);});
        const remove=document.createElement("button");remove.type="button";remove.className="aiw-run-button aiw-delete-meeting";remove.textContent="Delete";remove.addEventListener("click",async()=>{if(!window.confirm("Delete this meeting and its saved minutes permanently?"))return;remove.disabled=true;try{const deleted=await fetch("/api/ai-workforce-meetings",{method:"DELETE",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({meetingId:meeting.id})});const result=await deleted.json().catch(()=>({}));if(!deleted.ok)throw new Error(result.error||"Could not delete this meeting.");await refreshMeetingMinutes();}catch(error){remove.disabled=false;window.alert(error.message||"Could not delete this meeting.");}});
        controls.append(download,remove);card.append(controls);host.append(card);
      });
    }catch(error){host.replaceChildren(Object.assign(document.createElement("div"),{className:"admin-empty-state admin-error-state",textContent:error.message||"Could not load meeting history."}));}
  }
  document.getElementById("aiwMeetingMinutesRefresh")?.addEventListener("click",refreshMeetingMinutes);
  window.addEventListener("beforeunload",()=>{if(liveMeetingId){const meetingId=liveMeetingId;fetch("/api/ai-workforce-meeting-abort",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({meetingId}),keepalive:true}).catch(()=>{});liveMeetingId=null;}closeLiveMeeting();});
  document.getElementById("aiWorkforceRefresh").onclick=refreshAiWorkforce;
  const boardroomRefresh=document.getElementById("aiwBoardroomRefresh");if(boardroomRefresh)boardroomRefresh.onclick=refreshAiWorkforce;
  document.getElementById("aiwTaskForm").addEventListener("submit",async event=>{
    event.preventDefault();
    const form=event.currentTarget,button=form.querySelector("button[type='submit']"),message=document.getElementById("aiwTaskMessage");
    button.disabled=true;button.textContent="Creating task…";message.textContent="";
    try{
      const response=await fetch("/api/ai-workforce",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify(Object.fromEntries(new FormData(form).entries()))});
      const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"Could not create task.");
      form.reset();message.textContent="Task added to the queue. Use Run task on its card to start the assigned department specialist.";
      await refreshAiWorkforce();
    }catch(error){message.textContent=error.message||"Could not create task.";}
    finally{button.disabled=false;button.textContent="Create task →";}
  });

  // Nova dashboards use one fixed brand theme; no theme toggle or saved theme state.
  portal.removeAttribute("data-theme");
  const originalShowPage = showPage;
  const showAdminPage = page => {
    originalShowPage(page);
    if (page === "subscriptions" && !landlords.length) refreshLandlords();
    if (page === "referrals") refreshReferralOffers();
    if (page === "ai-workforce" || page === "boardroom") refreshAiWorkforce();
    if (page === "meeting-minutes") refreshMeetingMinutes();
  };
  portal.querySelectorAll("[data-admin-page]").forEach(button => {
    button.onclick = () => showAdminPage(button.dataset.adminPage);
  });

  showPage("overview");
  refresh().catch(error => showMessage("Workspace opened, but some dashboard data could not refresh: " + (error.message || "Please use Refresh to try again.")));
}


async function loadLandlordSubscription(token) {
  clearStatus("Your Nova subscription", "Your landlord workspace is protected by a subscription access check.");
  const response = await fetch("/api/subscriptions", { headers: { Authorization: "Bearer " + token } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Your subscription status could not be checked.");
  const sub = data.subscription;
  if (sub.access_allowed) {
    document.body.classList.remove("auth-locked");
    gate.hidden = true;
    return true;
  }

  const instructions = data.payment_instructions || {};
  const panel = document.createElement("div");
  panel.className = "landlord-payment-gate";
  const amount = Number(sub.amount_due || 0);
  const money = value => "KSh " + Number(value || 0).toLocaleString("en-KE");
  const pending = sub.pending_payment;
  const title = document.createElement("h3");
  title.textContent = pending ? "Payment submitted for review" : "Activate your landlord workspace";
  const copy = document.createElement("p");
  copy.textContent = pending
    ? "Your bank deposit details are awaiting Super Admin verification. Your landlord dashboard remains locked until approval."
    : "Your 30-day free trial has ended. Make a manual bank deposit and submit the transaction details and screenshot below. Your dashboard unlocks after administrator approval.";
  const summary = document.createElement("div");
  summary.className = "landlord-payment-summary";
  summary.innerHTML = '<span>Registered units</span><b>' + Number(sub.unit_count || 0) + '</b><span>Rate per unit / month</span><b>' + money(instructions.rate_per_unit_kes || 100) + '</b><span>Amount due</span><strong>' + money(amount) + '</strong>';
  const bank = document.createElement("div");
  bank.className = "landlord-bank-instructions";
  const bankTitle = document.createElement("b");
  bankTitle.textContent = "Bank deposit instructions";
  const bankText = document.createElement("p");
  bankText.textContent = "Bank: " + (instructions.bank || "Postbank") + " · Account name: " + (instructions.account_name || "") + " · Account number: " + (instructions.account_number || "");
  const paybill = document.createElement("p");
  paybill.textContent = instructions.paybill ? "PayBill: " + instructions.paybill : "Postbank PayBill: awaiting confirmed PayBill number.";
  bank.append(bankTitle, bankText, paybill);
  panel.append(title, copy, summary, bank);

  if (pending) {
    const ref = document.createElement("p");
    ref.textContent = "Reference: " + pending.transaction_reference + " · Amount: " + money(pending.amount_kes) + " · Submitted: " + new Date(pending.created_at).toLocaleString("en-KE");
    panel.append(ref);
  } else {
    const form = document.createElement("form");
    form.className = "landlord-payment-form";
    const fields = [
      ["Deposit amount (KSh)", "number", "amountKes"],
      ["Bank transaction / deposit reference", "text", "transactionReference"],
      ["Deposit date", "date", "depositDate"]
    ];
    const inputs = {};
    fields.forEach(([label,type,name]) => {
      const wrap = document.createElement("label");
      wrap.textContent = label;
      const input = document.createElement("input");
      input.type = type;
      input.name = name;
      input.required = true;
      if (name === "amountKes") { input.min = "1"; input.step = "1"; input.value = String(amount); }
      inputs[name] = input;
      wrap.append(input);
      form.append(wrap);
    });
    const proofLabel = document.createElement("label");
    proofLabel.textContent = "Upload bank deposit screenshot (PNG, JPG or WebP; under 2 MB)";
    const proofInput = document.createElement("input");
    proofInput.type = "file";
    proofInput.accept = "image/png,image/jpeg,image/webp";
    proofInput.required = true;
    proofLabel.append(proofInput);
    form.append(proofLabel);
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "landlord-payment-submit";
    submit.textContent = "Submit deposit for approval";
    form.append(submit);
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const file = proofInput.files?.[0];
      if (!file || file.size > 2 * 1024 * 1024) {
        showMessage("Choose a valid deposit screenshot smaller than 2 MB.");
        return;
      }
      submit.disabled = true;
      submit.textContent = "Submitting for review…";
      try {
        const proofDataUrl = await new Promise((resolve,reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(new Error("Could not read the screenshot."));
          reader.readAsDataURL(file);
        });
        const result = await fetch("/api/subscriptions", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
          body: JSON.stringify({
            amountKes: Number(inputs.amountKes.value),
            transactionReference: inputs.transactionReference.value.trim(),
            depositDate: inputs.depositDate.value,
            proofDataUrl
          })
        });
        const body = await result.json().catch(() => ({}));
        if (!result.ok) throw new Error(body.error || "Payment submission failed.");
        await loadLandlordSubscription(token);
      } catch (error) {
        showMessage(error.message || "Payment submission failed.");
        submit.disabled = false;
        submit.textContent = "Submit deposit for approval";
      }
    });
    panel.append(form);
  }
  accountStatus.append(panel);
  addSignOut();
  document.body.classList.add("auth-locked");
  gate.hidden = false;
  return false;
}

async function loadTenantPortal(token, user) {
  const response = await fetch("/api/tenant-home", { headers: { Authorization: "Bearer " + token } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    clearStatus("Tenant workspace unavailable", data.error || "Nova could not load your tenancy.");
    addSignOut();
    return;
  }
  const moveOutResponse=await fetch("/api/move-outs",{headers:{Authorization:"Bearer "+token}});
  const moveOutData=await moveOutResponse.json().catch(()=>({}));
  if(!moveOutResponse.ok) { clearStatus("Move-out records unavailable",moveOutData.error||"Could not load move-out status."); addSignOut(); return; }
  const tenancy = data.tenancy;
  gate.hidden = true;
  document.getElementById("regularPortal").hidden = true;
  document.getElementById("caretakerPortal").hidden = true;
  document.getElementById("adminPortal").hidden = true;
  document.querySelector(".layout").hidden = true;
  const portal = document.getElementById("tenantPortal");
  portal.hidden = false;
  document.body.classList.remove("auth-locked");
  const name = user.fullName || user.email || "Tenant";
  document.getElementById("tenantProfileName").textContent = name;
  document.getElementById("tenantProfileEmail").textContent = user.email || "";
  document.getElementById("tenantWelcomeName").textContent = name.split(/\s+/)[0];
  document.getElementById("tenantPropertyName").textContent = tenancy.property_name || "Your property";
  document.getElementById("tenantPropertyAddress").textContent = [tenancy.address,tenancy.county].filter(Boolean).join(" · ");
  document.getElementById("tenantUnitNumber").textContent = tenancy.unit_number || "—";
  const money = value => "KSh " + Number(value || 0).toLocaleString("en-KE");
  document.getElementById("tenantMonthlyRent").textContent = money(tenancy.monthly_rent);
  document.getElementById("tenantDeposit").textContent = money(tenancy.deposit_amount);
  document.getElementById("tenantStartDate").textContent = new Date(tenancy.start_date + "T00:00:00").toLocaleDateString("en-KE");
  document.getElementById("tenantStatus").textContent = String(tenancy.status || "active").replace(/_/g," ");
  function renderTenantMoveOuts(snapshot) {
    const section=document.getElementById("tenantMoveOutSection");
    const form=document.getElementById("tenantMoveOutForm");
    const status=document.getElementById("tenantMoveOutStatus");
    const latest=(snapshot.requests||[])[0];
    const active=["active","notice_given"].includes(tenancy.status);
    section.hidden=!active && !latest;
    if(latest) {
      const labels={requested:"Waiting for caretaker inspection",inspection_pending:"Waiting for caretaker inspection",under_review:"Inspection submitted; waiting for landlord review",cleared:"Move-out cleared and tenancy closed",rejected:"Move-out request was not approved"};
      status.textContent=labels[latest.status]||("Request status: "+latest.status);
      if(latest.clearance_notes) status.textContent+=" · "+latest.clearance_notes;
    } else status.textContent=active?"No move-out request has been submitted.":"This tenancy is closed.";
    form.hidden=!active || Boolean(latest && ["requested","inspection_pending","under_review"].includes(latest.status));
    if(latest && latest.status==="rejected" && active) form.hidden=false;
  }
  renderTenantMoveOuts(moveOutData);
  document.getElementById("tenantMoveOutForm").onsubmit=async event=>{
    event.preventDefault();const button=event.currentTarget.querySelector('button[type="submit"]');button.disabled=true;
    try{
      const response=await fetch("/api/move-outs",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({requestedMoveOutDate:document.getElementById("tenantMoveOutDate").value,reason:document.getElementById("tenantMoveOutReason").value.trim()})});
      const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||"Could not submit move-out request.");
      const refresh=await fetch("/api/move-outs",{headers:{Authorization:"Bearer "+token}});const next=await refresh.json().catch(()=>({}));if(refresh.ok)renderTenantMoveOuts(next);
      showMessage("Move-out request submitted for inspection.",true);
    }catch(error){showMessage(error.message);}finally{button.disabled=false;}
  };
  const chargeHost=document.getElementById("tenantRentCharges");
  chargeHost.replaceChildren();
  (data.charges||[]).forEach(charge=>{
    const row=document.createElement("div");row.className="tenant-record-row";
    const copy=document.createElement("div");const title=document.createElement("b");title.textContent=new Date(charge.period_start+"T00:00:00").toLocaleDateString("en-KE",{month:"long",year:"numeric"});
    const dates=document.createElement("small");dates.textContent="Due "+new Date(charge.due_date+"T00:00:00").toLocaleDateString("en-KE");copy.append(title,dates);
    const amount=document.createElement("div");const due=document.createElement("b");due.textContent=money(charge.amount_due);const balance=document.createElement("small");const remaining=Math.max(0,Number(charge.amount_due)-Number(charge.amount_paid));balance.textContent=remaining===0?"Paid in full":"Balance "+money(remaining);amount.append(due,balance);
    row.append(copy,amount);chargeHost.append(row);
  });
  if(!chargeHost.children.length){const empty=document.createElement("p");empty.className="tenant-empty-record";empty.textContent="No rent charges have been recorded for this tenancy yet.";chargeHost.append(empty);}
  const paymentHost=document.getElementById("tenantPaymentHistory");paymentHost.replaceChildren();
  (data.payments||[]).forEach(payment=>{
    const row=document.createElement("div");row.className="tenant-record-row";
    const copy=document.createElement("div");const title=document.createElement("b");title.textContent=money(payment.amount)+" · "+String(payment.method||"").replace(/_/g," ");
    const detail=document.createElement("small");detail.textContent=new Date(payment.received_on).toLocaleDateString("en-KE")+" · "+(payment.payment_reference||"No reference");copy.append(title,detail);
    const status=document.createElement("small");status.textContent=payment.status==="recorded"?"Recorded":"Reversed";
    row.append(copy,status);paymentHost.append(row);
  });
  if(!paymentHost.children.length){const empty=document.createElement("p");empty.className="tenant-empty-record";empty.textContent="No payments have been recorded yet.";paymentHost.append(empty);}
  document.getElementById("tenantLandlordName").textContent = tenancy.landlord_name || "Not available";
  document.getElementById("tenantLandlordContact").textContent = [tenancy.landlord_phone,tenancy.landlord_email].filter(Boolean).join(" · ") || "Contact details not provided";
  document.getElementById("tenantCaretakerName").textContent = tenancy.caretaker_name || "Not assigned";
  document.getElementById("tenantCaretakerContact").textContent = [tenancy.caretaker_phone,tenancy.caretaker_email].filter(Boolean).join(" · ") || "No caretaker contact available";
  document.getElementById("tenantSignOut").onclick = async () => { await auth.signOut(); window.location.reload(); };
}


async function installNovaWorkspaceTools(portal, token, user) {
  if (!portal || portal.dataset.novaToolsReady === "true") return;
  portal.dataset.novaToolsReady = "true";
  const sideNav = portal.querySelector(".admin-sidebar .admin-nav:last-of-type, .caretaker-side-nav, .tenant-side-nav, .sidebar nav, .sidebar .nav");
  if (sideNav) {
    const items = [
      ["Messages", "✉", "messages", () => {
        document.querySelectorAll(".nova-workspace-nav-item").forEach(item => item.classList.remove("active"));
        sideNav.querySelector('[data-nova-workspace-action="messages"]')?.classList.add("active");
        document.getElementById("novaMessagingPanel")?.scrollIntoView({behavior:"smooth",block:"start"});
      }],
      ["Public listings", "⌂", "listings", () => {
        document.querySelectorAll(".nova-workspace-nav-item").forEach(item => item.classList.remove("active"));
        sideNav.querySelector('[data-nova-workspace-action="listings"]')?.classList.add("active");
        loadVacancies(token,user);
      }]
    ];
    items.forEach(([label,icon,key,action]) => {
      const button=document.createElement("button");
      button.type="button";
      button.className="admin-nav-item nova-workspace-nav-item";
      button.dataset.novaWorkspaceAction=key;
      button.title=label;
      const glyph=document.createElement("span");
      glyph.className="admin-nav-icon";
      glyph.setAttribute("aria-hidden","true");
      glyph.textContent=icon;
      button.append(glyph,document.createTextNode(label));
      button.addEventListener("click",action);
      sideNav.append(button);
    });
  }
  const host = portal.querySelector("main") || portal.querySelector(".admin-main") || portal;
  const panel=document.createElement("section");
  panel.id="novaMessagingPanel";panel.className="nova-messaging-panel";
  const title=document.createElement("div");title.className="nova-chat-heading";
  const heading=document.createElement("div");const h=document.createElement("h2");h.textContent="Messages";
  const p=document.createElement("p");p.textContent="Private conversations with people connected to your property workspace.";
  heading.append(h,p);title.append(heading);
  const grid=document.createElement("div");grid.className="nova-chat-grid";
  const contacts=document.createElement("div");contacts.className="nova-chat-contacts";
  const thread=document.createElement("div");thread.className="nova-chat-thread";
  const status=document.createElement("p");status.className="nova-chat-status";status.setAttribute("role","status");status.textContent="Loading conversations…";
  const messageList=document.createElement("div");messageList.className="nova-chat-messages";
  const form=document.createElement("form");form.className="nova-chat-compose";
  const input=document.createElement("textarea");input.className="nova-chat-input";input.maxLength=5000;input.rows=3;input.placeholder="Write a message…";input.setAttribute("aria-label","Write a message");input.required=true;
  const send=document.createElement("button");send.type="submit";send.textContent="Send message";form.append(input,send);
  thread.append(status,messageList,form);grid.append(contacts,thread);panel.append(title,grid);
  host.append(panel);
  let activeContact=null, activeConversation=null, contactsData=[];
  function renderContacts(conversations) {
    contacts.replaceChildren();
    const seen=new Set();
    const combined=[];
    (conversations||[]).forEach(c=>{const key=c.participant_id;if(!seen.has(key)){seen.add(key);combined.push({...c,existing:true});}});
    contactsData.forEach(c=>{if(!seen.has(c.id)){seen.add(c.id);combined.push({participant_id:c.id,participant_name:c.full_name,participant_role:c.role,existing:false});}});
    if(!combined.length){const empty=document.createElement("p");empty.textContent="No eligible contacts are available yet.";contacts.append(empty);return;}
    combined.forEach(c=>{
      const b=document.createElement("button");b.type="button";b.className="nova-chat-contact"+(activeContact===c.participant_id?" active":"");
      const name=document.createElement("strong");name.textContent=c.participant_name||"Nova user";
      const meta=document.createElement("small");meta.textContent=(c.participant_role||"").replace(/_/g," ");
      const preview=document.createElement("span");preview.textContent=c.last_message||"Start a conversation";
      b.append(name,meta,preview);b.onclick=()=>openContact(c);contacts.append(b);
    });
  }
  function renderMessages(messages) {
    messageList.replaceChildren();
    (messages||[]).forEach(m=>{
      const bubble=document.createElement("article");bubble.className="nova-chat-bubble"+(m.sender_id===user.id?" mine":"");
      const body=document.createElement("p");body.textContent=m.body;
      const time=document.createElement("small");time.textContent=new Date(m.created_at).toLocaleString("en-KE");
      bubble.append(body,time);messageList.append(bubble);
    });
    messageList.scrollTop=messageList.scrollHeight;
  }
  async function loadConversations(conversationId) {
    const url="/api/messages"+(conversationId?"?conversationId="+encodeURIComponent(conversationId):"");
    const response=await fetch(url,{headers:{Authorization:"Bearer "+token}});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.error||"Could not load messages.");
    contactsData=data.contacts||contactsData;
    renderContacts(data.conversations||[]);
    if(conversationId)renderMessages(data.messages||[]);
    return data;
  }
  async function openContact(contact) {
    activeContact=contact.participant_id;activeConversation=contact.conversation_id||null;
    status.textContent="Loading conversation…";renderContacts([]);
    try {
      if(activeConversation){await loadConversations(activeConversation);}
      else {messageList.replaceChildren();status.textContent="Start a conversation with "+contact.participant_name+".";}
      renderContacts((await loadConversations()).conversations||[]);
      const existing=(await loadConversations()).conversations?.find(c=>c.participant_id===activeContact);
      activeConversation=existing?.conversation_id||null;
      if(activeConversation)await loadConversations(activeConversation);
      else status.textContent="Start a conversation with "+contact.participant_name+".";
    } catch(error){status.textContent=error.message;}
  }
  form.onsubmit=async event=>{
    event.preventDefault();
    if(!activeContact){status.textContent="Choose a contact first.";return;}
    const body=input.value.trim();if(!body)return;
    send.disabled=true;status.textContent="Sending…";
    try{
      const response=await fetch("/api/messages",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({recipientId:activeContact,body})});
      const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"Message could not be sent.");
      input.value="";activeConversation=data.conversationId;
      await loadConversations(activeConversation);status.textContent="Message sent.";
    }catch(error){status.textContent=error.message;}finally{send.disabled=false;}
  };
  try{const data=await loadConversations();status.textContent=contactsData.length?"Choose a contact to view messages.":"No eligible contacts are available yet.";}
  catch(error){status.textContent=error.message;}
}

async function routeUser(user, token) {
  // A validated account always leaves the public welcome screen before its workspace opens.
  hideWelcomeScreen();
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
    await loadSuperAdminPortal(token, user);
    installNovaWorkspaceTools(document.getElementById("adminPortal"),token,user)
      .catch(error => console.warn("Nova messaging panel could not load:", error));
    return;
  }
  if (user.role === "caretaker") {
    await loadCaretakerPortal(token, user);
    await installNovaWorkspaceTools(document.getElementById("caretakerPortal"),token,user);
    return;
  }
  if (user.role === "tenant") {
    await loadTenantPortal(token, user);
    await installNovaWorkspaceTools(document.getElementById("tenantPortal"),token,user);
    return;
  }
  if (user.role === "regular_user") {
    clearStatus("Find a rental", "Browse available homes and send an enquiry directly to the responsible caretaker.");
    try { await loadVacancies(token, user); } catch (error) { showMessage(error.message); }
    return;
  }
  if (user.role === "landlord" && user.applicationStatus === "approved") {
    try {
      const canEnter = await loadLandlordSubscription(token);
      if (!canEnter) return;
    } catch (error) {
      clearStatus("Subscription verification required", error.message || "Nova could not verify your subscription. Your landlord workspace remains locked for safety.");
      addSignOut();
      return;
    }
    window.novaPortfolioToken = token;
    try {
      if (window.novaLoadPortfolio) await window.novaLoadPortfolio(token);
    } catch (error) {
      clearStatus("Portfolio data unavailable", error.message || "Nova could not load your saved properties and units.");
      addSignOut();
      return;
    }
    const name = user.fullName || user.email || "Nova account";
    const greeting = document.getElementById("overviewGreeting");
    if (greeting) greeting.textContent = "Welcome, " + name.split(/\s+/)[0];
    document.querySelectorAll(".workspace b, .user b").forEach((node) => node.textContent = name);
    document.querySelectorAll(".workspace small, .user small").forEach((node) => node.textContent = "Approved landlord");
    const browseHomesButton = document.getElementById("landlordBrowseHomes");
    if (browseHomesButton) browseHomesButton.onclick = () => loadVacancies(token, user);
    await installNovaWorkspaceTools(document.querySelector(".layout"),token,user);
    return;
  }
  clearStatus("Account status unavailable", "Your Nova account profile needs attention. Please contact the platform administrator.");
  addSignOut();
}

function applyProfilePhoto(url) {
  document.querySelectorAll(".workspace > .avatar, .sidebar-bottom > .user > .avatar, .topbar .top-right > .avatar, #adminContactAvatar").forEach((avatar) => {
    const image = document.createElement("img"); image.src = url; image.alt = "Profile photo"; image.loading = "lazy";
    avatar.replaceChildren(image); avatar.classList.add("has-profile-photo");
  });
  const caretakerAccount = document.querySelector(".caretaker-account");
  if (caretakerAccount && !caretakerAccount.querySelector(".caretaker-user-avatar")) {
    const image = document.createElement("img"); image.className = "caretaker-user-avatar"; image.src = url; image.alt = "Profile photo"; caretakerAccount.prepend(image);
  }
}

async function validateSession({ waitForSession = false } = {}) {
  const googleFlow = sessionStorage.getItem("novaGoogleSignInPending") === "true";
  const invitationFlow = Boolean(caretakerInviteToken || tenantInviteToken || tenantInviteEmail);
  const token = await getToken({ waitForSession: waitForSession || googleFlow || invitationFlow });
  if (!token) {
    showMessage(googleFlow
      ? "Google returned to Nova, but the sign-in session was not ready. Please try Continue with Google again."
      : "Your session could not be found. Please sign in again.");
    return false;
  }
  let response = await fetch("/api/me", { headers: { Authorization: `Bearer ${token}` } });
  if (caretakerInviteToken || tenantInviteToken || tenantInviteEmail) {
    const currentProfile = await response.clone().json().catch(() => ({}));
    const isTenantInvitation = Boolean(tenantInviteToken || tenantInviteEmail);
    const allowedRoles = caretakerInviteToken ? ["regular_user", "caretaker"] : ["regular_user", "tenant"];
    const canAccept = response.ok
      ? allowedRoles.includes(currentProfile.user?.role)
      : currentProfile.code === "profile_not_provisioned";
    if (canAccept) {
      const pendingRegistration = JSON.parse(sessionStorage.getItem("novaPendingRegistration") || "{}");
      await registerProfile(token, {
        ...pendingRegistration,
        fullName: pendingRegistration.fullName || currentProfile.user?.fullName || "",
        accountType: pendingRegistration.accountType || (isTenantInvitation ? "tenant" : "caretaker"),
        invitationToken: caretakerInviteToken,
        tenantInvitationToken: tenantInviteToken,
        acceptTenantInvitation: isTenantInvitation
      });
      window.history.replaceState({}, "", window.location.pathname);
      response = await fetch("/api/me", { headers: { Authorization: `Bearer ${token}` } });
    } else if (response.ok) {
      throw new Error("This invitation is not valid for the signed-in account.");
    }
  }
  if (response.status === 403) {
    const pending = sessionStorage.getItem("novaPendingRegistration");
    if (pending) {
      await registerProfile(token, JSON.parse(pending));
      response = await fetch("/api/me", { headers: { Authorization: `Bearer ${token}` } });
    } else if (googleFlow) {
      await registerProfile(token, { accountType: "regular_user" });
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
      showMessage("Complete sign-up before accessing your Nova account.");
      return false;
    }
    throw new Error(result.error || "We could not verify your Nova account.");
  }
  if (googleFlow && result.user?.role !== "regular_user") {
    await auth.signOut();
    sessionStorage.removeItem("novaGoogleSignInPending");
    showMessage("Google sign-in is available for regular-user accounts. Landlords and team members should use email and password.");
    return false;
  }
  if (result.user?.profilePhotoKey) { /* the server retains only the private object key */ }
  await routeUser(result.user, token);
  if (result.user?.profilePhotoUrl) applyProfilePhoto(result.user.profilePhotoUrl);
  fetch("/api/profile-photo", { headers: { Authorization: `Bearer ${token}` } })
    .then(response => response.ok ? response.json() : null)
    .then(photoData => { if (photoData?.url) applyProfilePhoto(photoData.url); })
    .catch(() => {});
  if (googleFlow) sessionStorage.removeItem("novaGoogleSignInPending");
  return true;
}

document.getElementById("showRegister").addEventListener("click", () => {
  signInForm.hidden = true;
  accountStatus.hidden = true;
  if (sessionStorage.getItem("novaPendingEmail")) {
    registerForm.hidden = true;
    if (googleSignInGroup) googleSignInGroup.hidden = true;
    verifyForm.hidden = false;
  } else {
    registerForm.hidden = false;
    syncGoogleRegistrationOption();
    verifyForm.hidden = true;
  }
  showMessage("");
});
forgotPasswordButton?.addEventListener("click", () => {
  signInForm.hidden = true;
  registerForm.hidden = true;
  verifyForm.hidden = true;
  resetPasswordForm.hidden = false;
  if (googleSignInGroup) googleSignInGroup.hidden = true;
  document.getElementById("resetEmail").value = document.getElementById("authEmail").value.trim() || caretakerInviteEmail;
  showMessage("Enter your account email and request a reset code. After changing your password, sign in here to accept the caretaker invitation.");
});

sendResetCodeButton?.addEventListener("click", async () => {
  const email = document.getElementById("resetEmail").value.trim();
  if (!email) { showMessage("Enter the email address for your Nova account."); return; }
  sendResetCodeButton.disabled = true;
  try {
    const result = await auth.forgetPassword.emailOtp({ email });
    if (result?.error) throw new Error(result.error.message || "Could not send the reset code.");
    showMessage("If the account can receive reset codes, a code has been sent. Check the inbox for " + email + ".", true);
  } catch (error) {
    showMessage(error?.message || "Could not send the reset code. Please try again.");
  } finally { sendResetCodeButton.disabled = false; }
});

resetPasswordForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = document.getElementById("resetEmail").value.trim();
  const otp = document.getElementById("resetCode").value.replace(/\D/g, "").slice(0, 6);
  const password = document.getElementById("newPassword").value;
  document.getElementById("resetCode").value = otp;
  if (!/^\d{6}$/.test(otp)) { showMessage("Enter the 6-digit reset code from your email."); return; }
  if (password.length < 8) { showMessage("Your new password must be at least 8 characters."); return; }
  resetPasswordButton.disabled = true;
  try {
    const checked = await auth.emailOtp.checkVerificationOtp({ email, otp, type: "forget-password" });
    if (checked?.error || checked?.data?.success === false) throw new Error(checked?.error?.message || "That reset code is invalid or expired. Request a new one.");
    const result = await auth.emailOtp.resetPassword({ email, otp, password });
    if (result?.error) throw new Error(result.error.message || "Could not update your password.");
    resetPasswordForm.hidden = true;
    signInForm.hidden = false;
    document.getElementById("authEmail").value = email;
    document.getElementById("authPassword").value = "";
    if (googleSignInGroup) googleSignInGroup.hidden = Boolean(caretakerInviteToken || tenantInviteToken);
    showMessage("Password updated. Sign in with your new password to continue and accept your invitation.", true);
  } catch (error) {
    showMessage(error?.message || "Password reset failed. Request a new code and try again.");
  } finally { resetPasswordButton.disabled = false; }
});

document.getElementById("resetBackButton")?.addEventListener("click", () => {
  resetPasswordForm.hidden = true;
  signInForm.hidden = false;
  if (googleSignInGroup) googleSignInGroup.hidden = Boolean(caretakerInviteToken || tenantInviteToken);
  showMessage("");
});

document.getElementById("backToSignIn").addEventListener("click", () => {
  registerForm.hidden = true;
  if (googleSignInGroup) googleSignInGroup.hidden = Boolean(caretakerInviteToken || tenantInviteToken);
  verifyForm.hidden = true;
  signInForm.hidden = false;
  showMessage("");
});
function syncGoogleRegistrationOption() {
  const isLandlord = accountType.value === "landlord";
  const needsPhoto = isLandlord || Boolean(caretakerInviteToken);
  landlordFields.hidden = !isLandlord;
  if (profilePhotoField) profilePhotoField.hidden = !needsPhoto;
  const photoLabel = profilePhotoField?.querySelector('label[for="registerProfilePhoto"]');
  if (photoLabel) photoLabel.textContent = isLandlord ? "Profile photo (required)" : "Profile photo (optional)";
  if (googleSignInGroup) googleSignInGroup.hidden = isLandlord || Boolean(caretakerInviteToken) || Boolean(tenantInviteToken);
}
accountType.addEventListener("change", syncGoogleRegistrationOption);
if (profilePhotoInput) profilePhotoInput.addEventListener("change", () => {
  pendingProfilePhoto = profilePhotoInput.files?.[0] || null;
  if (profilePhotoFileName) profilePhotoFileName.textContent = pendingProfilePhoto?.name || "No photo selected";
  if (!profilePhotoPreview) return;
  profilePhotoPreview.replaceChildren();
  if (!pendingProfilePhoto) { const plus = document.createElement("span"); plus.textContent = "+"; profilePhotoPreview.append(plus); return; }
  if (pendingProfilePhoto.size > 5 * 1024 * 1024 || !["image/jpeg","image/png","image/webp"].includes(pendingProfilePhoto.type)) {
    pendingProfilePhoto = null; profilePhotoInput.value = ""; const plus = document.createElement("span"); plus.textContent = "+"; profilePhotoPreview.append(plus); showMessage("Choose a JPG, PNG or WebP photo under 5 MB."); return;
  }
  const image = document.createElement("img"); image.alt = "Profile photo preview"; image.src = URL.createObjectURL(pendingProfilePhoto); profilePhotoPreview.append(image);
});
syncGoogleRegistrationOption();

registerForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const details = {
    fullName: document.getElementById("registerName").value.trim(),
    accountType: accountType.value,
    phone: document.getElementById("registerPhone").value.trim(),
    location: document.getElementById("registerLocation").value.trim(),
    propertyPortfolio: document.getElementById("registerPortfolio").value.trim(),
    invitationToken: caretakerInviteToken,
    tenantInvitationToken: tenantInviteToken
  };
  const email = document.getElementById("registerEmail").value.trim();
  const password = document.getElementById("registerPassword").value;
  if (details.accountType === "landlord" && !pendingProfilePhoto) {
    showMessage("Upload a profile photo to continue.");
    return;
  }
  if (details.accountType === "landlord" && (!details.phone || !details.location)) {
    showMessage("Landlord registration requires a phone number and property location.");
    return;
  }
  registerButton.disabled = true;
  registerButton.innerHTML = '<span class="button-spinner" aria-hidden="true"></span> Creating account…';
  showMessage("");
  try {
    sessionStorage.setItem("novaPendingRegistration", JSON.stringify(details));
    const signup = await auth.signUp.email({ name: details.fullName, email, password });
    if (signup?.error) throw new Error(signup.error.message || "Could not create your account.");
    sessionStorage.setItem("novaPendingEmail", email);
    registerForm.hidden = true;
    signInForm.hidden = true;
    if (googleSignInGroup) googleSignInGroup.hidden = true;
    verifyForm.hidden = false;
    verifyForm.classList.add("is-entering");
    window.setTimeout(() => verifyForm.classList.remove("is-entering"), 500);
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
  const otp = verificationCode.value.replace(/\D/g, "").slice(0, 6);
  verificationCode.value = otp;
  if (!/^\d{6}$/.test(otp)) {
    showMessage("Enter the 6-digit verification code from your email.");
    verificationCode.focus();
    return;
  }
  if (!email) {
    showMessage("Your pending registration was not found. Please sign in or create your account again.");
    return;
  }
  verifyButton.disabled = true;
  verifyButton.innerHTML = '<span class="button-spinner" aria-hidden="true"></span> Verifying email…';
  showMessage("");
  try {
    if (sessionStorage.getItem("novaEmailVerifiedPending") !== "true") {
      const result = await auth.emailOtp.verifyEmail({ email, otp });
      if (result?.error) throw new Error(result.error.message || "The verification code could not be accepted.");
      sessionStorage.setItem("novaEmailVerifiedPending", "true");
    }
    verifyForm.classList.add("is-complete");
    const token = await getToken();
    const detailsText = sessionStorage.getItem("novaPendingRegistration");
    let tenantInvitationCompleted = false;
    if (token && detailsText) {
      const details = JSON.parse(detailsText);
      await registerProfile(token, details);
      tenantInvitationCompleted = Boolean(details.tenantInvitationToken);
      if (tenantInvitationCompleted) {
        const opened = await validateSession({ waitForSession: true });
        if (!opened) throw new Error("Your email is verified, but Nova could not open the tenant workspace. Sign in using this same email to finish.");
        return;
      }
      await auth.signOut();
    }
    verifyForm.hidden = true;
    verifyForm.classList.remove("is-complete");
    signInForm.hidden = false;
    registerForm.hidden = true;
    if (googleSignInGroup) googleSignInGroup.hidden = Boolean(caretakerInviteToken || tenantInviteToken);
    document.querySelector(".auth-switch").hidden = false;
    sessionStorage.removeItem("novaPendingEmail");
    showMessage("Email verified. Please sign in to continue to your Nova account.", true);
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
  if (googleSignInGroup) googleSignInGroup.hidden = Boolean(caretakerInviteToken || tenantInviteToken);
  showMessage("You can return to verification after creating your account.", true);
});

signInForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = document.getElementById("authEmail").value.trim();
  const password = document.getElementById("authPassword").value;
  signInButton.disabled = true;
  signInButton.textContent = "Signing in…";
  showMessage("");
  let credentialsAccepted = false;
  try {
    const result = await auth.signIn.email({ email, password, rememberMe: true });
    if (result?.error) throw new Error(result.error.message || "Sign-in failed.");
    credentialsAccepted = true;
    const accepted = await validateSession({ waitForSession: true });
    if (!accepted && !message.textContent) showMessage("Your session could not be verified. Please try again.");
  } catch (error) {
    showMessage(error?.message || (credentialsAccepted
      ? "Your credentials were accepted, but Nova could not finish opening your workspace."
      : "Sign-in failed. Please check your details and try again."));
  } finally {
    signInButton.disabled = false;
    signInButton.innerHTML = 'Sign in <span aria-hidden="true">→</span>';
  }
});


if (googleSignInButton) {
  googleSignInButton.addEventListener("click", async () => {
    googleSignInButton.disabled = true;
    googleSignInButton.textContent = "Connecting to Google…";
    showMessage("");
    sessionStorage.setItem("novaGoogleSignInPending", "true");
    try {
      const result = await auth.signIn.social({
        provider: "google",
        callbackURL: window.location.origin + window.location.pathname
      });
      if (result?.error) throw new Error(result.error.message || "Google sign-in could not be started.");
    } catch (error) {
      sessionStorage.removeItem("novaGoogleSignInPending");
      showMessage(error?.message || "Google sign-in is temporarily unavailable.");
      googleSignInButton.disabled = false;
      googleSignInButton.innerHTML = '<span class="google-mark" aria-hidden="true">G</span> Continue with Google';
    }
  });
}

document.body.classList.add("auth-locked");
const welcomeGetStartedButton = document.getElementById("welcomeGetStartedButton");
const hasPendingAuthFlow = Boolean(sessionStorage.getItem("novaPendingEmail") || sessionStorage.getItem("novaGoogleSignInPending") === "true" || caretakerInviteToken || tenantInviteToken);
gate.hidden = !hasPendingAuthFlow;
if (welcomeScreen) welcomeScreen.hidden = true;
function openNovaAuth(mode) {
  const publicPortal = document.getElementById("regularPortal");
  if (publicPortal) publicPortal.hidden = true;
  document.body.classList.remove("portal-active");
  document.body.classList.add("auth-locked");
  gate.hidden = false;
  if (welcomeScreen) welcomeScreen.hidden = true;
  gate.hidden = false;
  signInForm.hidden = mode !== "login";
  registerForm.hidden = mode !== "signup";
  verifyForm.hidden = true;
  resetPasswordForm.hidden = true;
  accountStatus.hidden = true;
  if (googleSignInGroup) googleSignInGroup.hidden = true;
  document.querySelector(".auth-switch").hidden = mode === "signup";
  showMessage("");
  if (mode === "signup") syncGoogleRegistrationOption();
  const focusTarget = mode === "signup" ? document.getElementById("registerName") : document.getElementById("authEmail");
  window.setTimeout(() => focusTarget?.focus(), 80);
}
welcomeGetStartedButton?.addEventListener("click", () => openNovaAuth("login"));
document.getElementById("returnToPublicListings")?.addEventListener("click", async () => {
  gate.hidden = true;
  const publicPortal = document.getElementById("regularPortal");
  if (publicPortal) publicPortal.hidden = false;
  if (welcomeScreen) welcomeScreen.hidden = true;
  document.body.classList.remove("auth-locked");
  document.body.classList.add("portal-active");
  await loadVacancies(null, null);
});
if (sessionStorage.getItem("novaPendingEmail")) {
  signInForm.hidden = true;
  registerForm.hidden = true;
  if (googleSignInGroup) googleSignInGroup.hidden = true;
  verifyForm.hidden = false;
  showMessage("Continue by entering the verification code sent to your email.", true);
} else if (sessionStorage.getItem("novaGoogleSignInPending") === "true") {
  validateSession().then((accepted) => {
    if (!accepted) {
      sessionStorage.removeItem("novaGoogleSignInPending");
      googleSignInButton.disabled = false;
      googleSignInButton.innerHTML = '<span class="google-mark" aria-hidden="true">G</span> Continue with Google';
    }
  }).catch((error) => {
    sessionStorage.removeItem("novaGoogleSignInPending");
    googleSignInButton.disabled = false;
    googleSignInButton.innerHTML = '<span class="google-mark" aria-hidden="true">G</span> Continue with Google';
    showMessage(error?.message || "Google sign-in could not be completed.");
  });
} else {
  // Public property discovery is the default landing experience. Restore a valid
  // management session when one exists; otherwise load listings without an account.
  signInForm.hidden = false;
  registerForm.hidden = true;
  verifyForm.hidden = true;
  resetPasswordForm.hidden = true;
  accountStatus.hidden = true;
  if (googleSignInGroup) googleSignInGroup.hidden = true;
  document.querySelector(".auth-switch").hidden = false;
  showMessage("");
  (async () => {
    try {
      const token = await getToken();
      if (token) {
        try {
          const accepted = await validateSession();
          if (accepted) return;
        } catch (error) {
          console.warn("Saved Nova session could not be restored; showing public listings.", error.message);
        }
      }
      if (welcomeScreen) welcomeScreen.hidden = true;
      gate.hidden = true;
      const publicPortal = document.getElementById("regularPortal");
      if (publicPortal) publicPortal.hidden = false;
      document.body.classList.remove("auth-locked");
      document.body.classList.add("portal-active");
      await loadVacancies(null, null);
    } catch (error) {
      console.error("Public property listings could not be opened.", error);
      if (welcomeScreen) welcomeScreen.hidden = true;
      gate.hidden = true;
      const publicPortal = document.getElementById("regularPortal");
      if (publicPortal) publicPortal.hidden = false;
      document.body.classList.remove("auth-locked");
      document.body.classList.add("portal-active");
      showMessage(error.message || "Property listings are temporarily unavailable.");
    }
  })();
}
