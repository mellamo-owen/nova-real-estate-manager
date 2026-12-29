document.addEventListener("DOMContentLoaded", () => {
  const $ = (id) => document.getElementById(id);
  const state = {
    properties: [],
    units: [],
    caretakerAssignments: [],
    caretakerInvitations: [],
    payments: [],
    remittances: [],
    rentCharges: [],
    moveOuts: [],
    saleEnquiries: [],
    serviceRequests: []
  };

  const money = (amount) => new Intl.NumberFormat("en-KE",{style:"currency",currency:"KES",maximumFractionDigits:0}).format(amount);
  const safe = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
  let toastTimer;
  let portfolioToken = "";

  async function loadPortfolio(token) {
    portfolioToken = token || portfolioToken;
    if (!portfolioToken) return;
    const response = await fetch("/api/portfolio", {
      headers: { Authorization: "Bearer " + portfolioToken }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Could not load your saved properties and units.");
    state.saleEnquiries = data.saleEnquiries || [];
    state.properties = (data.properties || []).map((property) => ({
      id: property.id,
      name: property.name,
      location: [property.address, property.county].filter(Boolean).join(" · "),
      units: Number(property.units || 0),
      image: property.image_url || "",
      saleEnabled: Boolean(property.sale_enabled),
      askingPrice: Number(property.asking_price || 0),
      saleDescription: property.sale_description || "",
      occupied: Number(property.occupied || 0),
      caretaker: property.caretaker || "Unassigned",
      tone: "blue"
    }));
    state.units = (data.units || []).map((unit) => ({
      id: unit.unit_number,
      recordId: unit.id,
      propertyId: unit.property_id,
      building: unit.building,
      tenant: unit.tenant || "Vacant",
      rent: Number(unit.monthly_rent || 0),
      paid: 0,
      status: unit.status === "vacant" ? "Vacant" : unit.status === "reserved" ? "Reserved" : unit.status === "maintenance" ? "Maintenance" : unit.status === "inactive" ? "Inactive" : "Occupied",
      phone: unit.phone || "—",
      vacancyListingId: unit.vacancy_listing_id || null,
      vacancyHeadline: unit.vacancy_headline || "",
      vacancyDescription: unit.vacancy_description || "",
      vacancyPublished: Boolean(unit.vacancy_published)
    }));
    await loadLandlordFinances();
    await loadMoveOuts();
    await loadServiceRequests();
    await loadAdminContact();
    render();
    await loadCaretakers();
  }

  async function loadLandlordFinances() {
    if (!portfolioToken) return;
    const response = await fetch("/api/landlord-finances", { headers: { Authorization: "Bearer " + portfolioToken } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Could not load rent and remittance records.");
    state.rentCharges = data.charges || [];
    state.payments = (data.payments || []).map(payment => ({
      id: payment.id,
      ref: payment.payment_reference || String(payment.id).slice(0,8).toUpperCase(),
      tenant: payment.tenant_name,
      unit: payment.unit_number,
      building: payment.property_name,
      date: new Date(payment.received_on).toLocaleDateString("en-KE"),
      by: payment.recorded_by || "Caretaker",
      amount: Number(payment.amount || 0),
      status: payment.status === "recorded" ? "Recorded" : "Reversed"
    }));
    state.remittances = (data.remittances || []).map(report => ({
      id: report.id,
      building: report.property_name,
      caretaker: report.caretaker_name,
      amount: Number(report.amount_reported || 0),
      date: new Date(report.submitted_at).toLocaleDateString("en-KE"),
      period: new Date(report.period_start + "T00:00:00").toLocaleDateString("en-KE") + " – " + new Date(report.period_end + "T00:00:00").toLocaleDateString("en-KE"),
      status: report.status === "submitted" ? "Pending" : report.status === "confirmed" ? "Confirmed" : "Rejected"
    }));
    const currentMonth = new Date().toISOString().slice(0,7);
    state.units.forEach(unit => {
      const charge = state.rentCharges.find(item => item.unit_id === unit.recordId && String(item.period_start).slice(0,7) === currentMonth);
      unit.paid = Number(charge?.amount_paid || 0);
    });
  }

  async function loadMoveOuts() {
    if (!portfolioToken) return;
    const response=await fetch("/api/move-outs",{headers:{Authorization:"Bearer "+portfolioToken}});
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.error||"Could not load move-out requests.");
    state.moveOuts=data.requests||[];
  }
  async function loadServiceRequests() {
    if (!portfolioToken) return;
    const response = await fetch("/api/service-requests", { headers: { Authorization: "Bearer " + portfolioToken } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Could not load unit service requests.");
    state.serviceRequests = data.requests || [];
    renderServiceRequests();
  }

  function renderServiceRequests() {
    const host = $("serviceRequestRows");
    if (!host) return;
    host.replaceChildren();
    if (!state.serviceRequests.length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = "No service requests have been reported by your caretakers.";
      host.append(empty);
      return;
    }
    state.serviceRequests.forEach(request => {
      const card = document.createElement("article");
      card.className = "caretaker-service-card";
      const title = document.createElement("h3");
      title.textContent = request.title + " · " + request.property_name + " / Unit " + request.unit_number;
      const details = document.createElement("p");
      details.textContent = request.description;
      const meta = document.createElement("small");
      meta.textContent = "Reported by " + request.reporter_name + " · " + new Date(request.created_at).toLocaleString("en-KE") + " · Current status: " + request.status.replace(/_/g," ");
      const controls = document.createElement("div");
      controls.className = "service-request-controls";
      const select = document.createElement("select");
      select.setAttribute("aria-label","Update service request status");
      [["open","Open"],["in_progress","In progress"],["resolved","Resolved"],["closed","Closed"]].forEach(([value,label]) => {
        const option = document.createElement("option"); option.value=value; option.textContent=label; select.append(option);
      });
      select.value = request.status;
      const notes = document.createElement("input");
      notes.type = "text"; notes.maxLength=1200; notes.placeholder="Resolution / follow-up note (optional)";
      notes.value = request.resolution_notes || "";
      const save = document.createElement("button");
      save.type="button"; save.className="secondary"; save.textContent="Save update";
      save.dataset.serviceUpdate=request.id;
      controls.append(select,notes,save);
      card.append(title,details,meta,controls);
      host.append(card);
    });
  }


  async function loadAdminContact() {
    if (!portfolioToken) return;
    try {
      const response = await fetch("/api/platform-contact", {
        headers: { Authorization: "Bearer " + portfolioToken }
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not load administrator contact details.");
      const name = $("landlordAdminName");
      const phone = $("landlordAdminPhone");
      const avatar = $("landlordAdminAvatar");
      const call = $("landlordAdminCall");
      const whatsapp = $("landlordAdminWhatsApp");
      if (name) name.textContent = data.fullName || "Nova Super Admin";
      if (phone) { phone.textContent = data.phone || "0723510672"; phone.href = "tel:" + (data.phone || "0723510672"); }
      if (call) call.href = "tel:" + (data.phone || "0723510672");
      if (whatsapp) whatsapp.href = "https://wa.me/" + String(data.phone || "0723510672").replace(/\\D/g, "").replace(/^0/, "254");
      if (avatar && data.photoUrl) {
        const image = document.createElement("img");
        image.src = data.photoUrl;
        image.alt = "Nova administrator profile photo";
        image.loading = "lazy";
        avatar.replaceChildren(image);
        avatar.classList.add("has-photo");
      }
    } catch (error) {
      console.warn("Nova administrator contact could not be loaded:", error.message);
    }
  }

  async function loadCaretakers() {
    if (!portfolioToken) return;
    const response = await fetch("/api/caretaker-invitations", {
      headers: { Authorization: "Bearer " + portfolioToken }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Could not load caretaker access.");
    state.caretakerAssignments = data.assignments || [];
    state.caretakerInvitations = data.invitations || [];
    render();
  }

  window.novaLoadPortfolio = loadPortfolio;
  if (window.novaPortfolioToken) {
    loadPortfolio(window.novaPortfolioToken).catch((error) => toast(error.message));
  }

  function toast(message) {
    const box = $("toast");
    if (!box) return;
    box.textContent = message;
    box.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => box.classList.remove("show"), 2600);
  }

  function go(page) {
    document.querySelectorAll(".page").forEach((section) => section.classList.remove("active"));
    const target = $("page-" + page);
    if (target) target.classList.add("active");
    document.querySelectorAll(".nav[data-page]").forEach((button) => button.classList.toggle("active", button.dataset.page === page));
    if ($("crumb")) $("crumb").textContent = page;
    if ($("sidebar")) $("sidebar").classList.remove("open");
    render();
  }

  function statusPill(status) {
    return '<span class="status ' + safe(status.toLowerCase().replace(/[^a-z]/g,"")) + '">' + safe(status) + '</span>';
  }

  function propertyCard(property) {
    const occupancy = property.units ? Math.round(property.occupied / property.units * 100) : 0;
    return '<article class="property-card"><div class="property-card-top">' + (property.image ? '<img class="property-photo" src="' + safe(property.image) + '" alt="' + safe(property.name) + ' apartment photo">' : '<span class="building-icon ' + safe(property.tone) + '">⌂</span>') + '<span class="pill pending">Active</span></div><h3>' + safe(property.name) + '</h3><p>' + safe(property.location) + '</p><div class="property-metrics"><div><b>' + property.units + '</b><small>Total units</small></div><div><b>' + property.occupied + '</b><small>Occupied</small></div><div><b>' + (property.units-property.occupied) + '</b><small>Vacant</small></div></div><div class="property-progress"><i style="width:' + occupancy + '%"></i></div><div class="property-bottom"><span>' + occupancy + '% occupancy</span><span>● ' + safe(property.caretaker || "Unassigned") + '</span></div><button class="table-action property-sale-manage" data-property-sale="' + safe(property.id) + '">' + (property.saleEnabled ? "Edit sale listing" : "List for sale") + '</button></article>';
  }

  function unitRow(unit) {
    const listingAction = unit.status === "Vacant"
      ? '<button class="table-action" data-vacancy="' + safe(unit.recordId) + '">' + (unit.vacancyPublished ? "Edit listing" : "Publish vacancy") + '</button>' +
        (unit.vacancyPublished ? ' <button class="table-action" data-unpublish-vacancy="' + safe(unit.recordId) + '">Unpublish</button>' : "")
      : unit.status === "Reserved" ? statusPill("Invitation pending") : "—";
    return '<tr><td><strong>' + safe(unit.id) + '</strong><small>' + safe(unit.building) + '</small></td><td>' + safe(unit.tenant) + '<small>' + safe(unit.phone || "") + '</small></td><td>' + money(unit.rent) + '</td><td>' + money(unit.paid) + '</td><td>' + statusPill(unit.status) + '</td><td>' + listingAction + '</td></tr>';
  }

  function render() {
    const cards = state.properties.map(propertyCard).join("");
    const propertyEmpty = '<div class="empty-state">No properties have been added to this portfolio yet. Use “Add property” to get started.</div>';
    if ($("propertyCards")) $("propertyCards").innerHTML = cards || propertyEmpty;
    if ($("allProperties")) $("allProperties").innerHTML = cards || propertyEmpty;
    if ($("propertyCount")) $("propertyCount").textContent = state.properties.length;

    const search = ($("unitSearch")?.value || "").toLowerCase();
    const filter = $("statusFilter")?.value || "All statuses";
    const visibleUnits = state.units.filter((unit) => (filter === "All statuses" || unit.status === filter) && [unit.id,unit.building,unit.tenant].join(" ").toLowerCase().includes(search));
    const rows = visibleUnits.map(unitRow).join("") || '<tr><td colspan="6">No matching units found.</td></tr>';
    if ($("unitRows")) $("unitRows").innerHTML = rows;
    if ($("recentRows")) $("recentRows").innerHTML = state.units.slice(0,5).map(unitRow).join("") || '<tr><td colspan="6">No unit activity is available yet.</td></tr>';

    if ($("paymentRows")) $("paymentRows").innerHTML = state.payments.map((payment) => '<tr><td><strong>' + safe(payment.ref) + '</strong></td><td>' + safe(payment.tenant) + '<small>' + safe(payment.unit) + ' · ' + safe(payment.building) + '</small></td><td>' + safe(payment.date) + '</td><td>' + safe(payment.by) + '</td><td><strong>' + money(payment.amount) + '</strong></td><td>' + statusPill(payment.status) + '</td></tr>').join("") || '<tr><td colspan="6">No rent payments have been recorded yet.</td></tr>';

    if ($("remittanceRows")) $("remittanceRows").innerHTML = state.remittances.map((item) => '<tr><td>' + safe(item.building) + '</td><td>' + safe(item.caretaker) + '</td><td><strong>' + money(item.amount) + '</strong></td><td>' + safe(item.date) + '</td><td>' + safe(item.period) + '</td><td>' + (item.status === "Pending" ? '<button class="table-action" data-confirm="' + safe(item.id) + '">Confirm received</button>' : statusPill(item.status)) + '</td></tr>').join("") || '<tr><td colspan="6">No remittance reports have been submitted yet.</td></tr>';
    const pendingAmount = state.remittances.filter(item => item.status === "Pending").reduce((sum,item) => sum + item.amount,0);
    const confirmedAmount = state.remittances.filter(item => item.status === "Confirmed").reduce((sum,item) => sum + item.amount,0);
    const reportedAmount = state.remittances.reduce((sum,item) => sum + item.amount,0);
    if ($("remittanceAwaiting")) $("remittanceAwaiting").textContent = money(pendingAmount);
    if ($("remittanceConfirmed")) $("remittanceConfirmed").textContent = money(confirmedAmount);
    if ($("remittanceReported")) $("remittanceReported").textContent = money(reportedAmount);
    if ($("remittanceDifference")) $("remittanceDifference").textContent = money(pendingAmount);

    const now = new Date();
    const currentMonth = now.toISOString().slice(0,7);
    const monthCharges = state.rentCharges.filter(item => String(item.period_start).slice(0,7) === currentMonth);
    const occupied = state.units.filter(unit => unit.status === "Occupied");
    const expected = monthCharges.reduce((sum,item) => sum + Number(item.amount_due || 0),0);
    const collected = monthCharges.reduce((sum,item) => sum + Number(item.amount_paid || 0),0);
    const outstanding = Math.max(0,expected-collected);
    const rate = expected ? Math.min(100,Math.round(collected/expected*100)) : 0;
    const paidFull = occupied.filter(unit => { const charge=monthCharges.find(item=>item.unit_id===unit.recordId); return charge && Number(charge.amount_paid)>=Number(charge.amount_due); }).length;
    const paidPartial = occupied.filter(unit => { const charge=monthCharges.find(item=>item.unit_id===unit.recordId); return charge && Number(charge.amount_paid)>0 && Number(charge.amount_paid)<Number(charge.amount_due); }).length;
    const billableUnits = occupied.filter(unit => monthCharges.some(item => item.unit_id === unit.recordId));
    const paidUnpaid = Math.max(0,billableUnits.length-paidFull-paidPartial);
    if ($("overviewDate")) $("overviewDate").textContent = now.toLocaleDateString("en-KE",{weekday:"long",day:"numeric",month:"long",year:"numeric"}).toUpperCase();
    if ($("occupiedUnits")) $("occupiedUnits").textContent = occupied.length;
    if ($("totalUnits")) $("totalUnits").textContent = state.units.length;
    if ($("occupancyRate")) $("occupancyRate").textContent = (state.units.length?Math.round(occupied.length/state.units.length*100):0)+"% occupancy rate";
    if ($("rentCollected")) $("rentCollected").textContent = money(collected);
    if ($("rentOutstanding")) $("rentOutstanding").textContent = money(outstanding);
    if ($("overviewRentCollected")) $("overviewRentCollected").innerHTML = safe(money(collected)) + ' <small>collected this month</small>';
    if ($("overviewRentTrack")) $("overviewRentTrack").style.width = rate+"%";
    if ($("overviewRentRate")) $("overviewRentRate").textContent = rate+"% of expected rent";
    if ($("overviewRentExpected")) $("overviewRentExpected").textContent = money(expected)+" expected";
    if ($("paidFullCount")) $("paidFullCount").textContent = paidFull;
    if ($("paidPartialCount")) $("paidPartialCount").textContent = paidPartial;
    if ($("paidUnpaidCount")) $("paidUnpaidCount").textContent = paidUnpaid;
    const pendingReports = state.remittances.filter(item=>item.status==="Pending");
    if ($("overviewPendingRemittance")) $("overviewPendingRemittance").textContent = money(pendingReports.reduce((sum,item)=>sum+item.amount,0));
    if ($("overviewRemittanceNote")) $("overviewRemittanceNote").textContent = pendingReports.length+" report(s) awaiting receipt confirmation";
    if ($("overviewRemittanceStatus")) { $("overviewRemittanceStatus").textContent = pendingReports.length ? "Pending review" : "Up to date"; $("overviewRemittanceStatus").className = pendingReports.length ? "pill pending" : "pill"; }
    if ($("overviewRemittanceRows")) $("overviewRemittanceRows").innerHTML = state.remittances.slice(0,2).map(item=>'<div class="person-row"><div class="avatar">↗</div><div><b>'+safe(item.caretaker)+'</b><small>'+safe(item.building)+' · '+safe(item.date)+'</small></div><strong>'+money(item.amount)+'</strong></div>').join("") || '<p class="muted">No remittance reports have been submitted.</p>';

    if ($("saleEnquiries")) {
      $("saleEnquiries").innerHTML = state.saleEnquiries.map(item => {
        const date = item.created_at ? new Date(item.created_at).toLocaleString("en-KE") : "Recently";
        return '<article class="moveout-card sale-enquiry-card"><div class="moveout-card-top"><div><b>' + safe(item.full_name) + '</b><small>' + safe(item.property_name) + ' · ' + safe(item.address || item.county || "") + '</small></div>' + statusPill(item.status || "new") + '</div><p>' + safe(item.message) + '</p><p><b>Phone:</b> ' + safe(item.phone) + ' · <b>Received:</b> ' + safe(date) + '</p></article>';
      }).join("") || '<p class="muted">No property sale enquiries have been received yet.</p>';
    }

    if ($("moveOutRequests")) {
      $("moveOutRequests").innerHTML = state.moveOuts.map(request => {
        const canClear = request.status === "under_review" && request.keys_returned === true && String(request.requested_move_out_date).slice(0,10) <= new Date().toISOString().slice(0,10);
        const action = request.status === "under_review"
          ? (canClear ? '<button class="table-action" data-moveout-clear="' + safe(request.id) + '">Confirm clearance</button>' : '<span class="muted">Awaiting move-out date or key return</span>') + ' <button class="table-action" data-moveout-reject="' + safe(request.id) + '">Reject</button>'
          : '<span class="status">' + safe(request.status.replace(/_/g," ")) + '</span>';
        return '<article class="moveout-card"><div class="moveout-card-top"><div><b>' + safe(request.tenant_name) + ' · Unit ' + safe(request.unit_number) + '</b><small>' + safe(request.property_name) + ' · Requested ' + safe(new Date(request.requested_move_out_date+"T00:00:00").toLocaleDateString("en-KE")) + '</small></div>' + statusPill(request.status.replace(/_/g," ")) + '</div><p>' + safe(request.reason || "No reason supplied") + '</p><p><b>Caretaker:</b> ' + safe(request.caretaker_name || "Not inspected") + ' · <b>Keys returned:</b> ' + (request.keys_returned ? "Yes" : "No") + '</p><p><b>Inspection:</b> ' + safe(request.condition_notes || "Awaiting caretaker inspection") + '</p><div class="moveout-card-actions">' + action + '</div></article>';
      }).join("") || '<p class="muted">No live move-out requests have been submitted.</p>';
    }

    if ($("caretakerRows")) {
      const assigned = state.caretakerAssignments.map((person) => {
        const initials = String(person.full_name || "C").split(/\s+/).map((part) => part[0]).join("").slice(0,2).toUpperCase();
        return '<div class="user-row"><div class="avatar">' + safe(initials) + '</div><div><b>' + safe(person.full_name) + '</b><small>' + safe(person.email) + ' · ' + safe(person.property_name) + '</small></div>' + statusPill("Active") + '<button class="table-action" data-remove-assignment="' + safe(person.id) + '">Remove access</button></div>';
      }).join("");
      const pending = state.caretakerInvitations.map((invite) =>
        '<div class="user-row"><div class="avatar">IN</div><div><b>' + safe(invite.full_name || invite.email) + '</b><small>' + safe(invite.email) + ' · ' + safe(invite.property_name) + ' · Expires ' + safe(new Date(invite.expires_at).toLocaleDateString()) + '</small></div><button class="table-action" data-revoke-invite="' + safe(invite.id) + '">Revoke</button></div>'
      ).join("");
      $("caretakerRows").innerHTML = assigned + pending || '<p class="muted">No caretakers are assigned yet. Invite a trusted caretaker to get started.</p>';
    }
  }

  function closeModal() {
    if ($("modal")) $("modal").classList.remove("open");
  }

  function openForm(title, fields, onSave) {
    const modal = $("modal");
    const body = $("modalBody");
    if (!modal || !body) return;
    $("modalTitle").textContent = title;
    body.innerHTML = '<form class="form-grid" id="recordForm" novalidate>' + fields.map((field) => {
      const required = field.required === false ? "" : "required";
      const control = field.name === "propertyPhotos"
        ? '<label class="property-photo-picker" for="propertyPhotos"><span class="property-photo-picker-preview" id="propertyPhotosPreview"><span>＋</span></span><span class="property-photo-picker-copy"><b id="propertyPhotosTitle">Tap to add property photos</b><small id="propertyPhotosHint">Optional · Add up to 10 JPG, PNG or WebP photos · 5 MB each</small></span><input id="propertyPhotos" name="propertyPhotos" type="file" accept="image/jpeg,image/png,image/webp" multiple hidden></label>'
        : field.options
          ? '<select id="' + safe(field.name) + '" name="' + safe(field.name) + '" ' + required + '>' + field.options.map((option) => '<option value="' + safe(option) + '">' + safe(option) + '</option>').join("") + '</select>'
          : field.type === "textarea"
            ? '<textarea id="' + safe(field.name) + '" name="' + safe(field.name) + '" rows="' + safe(field.rows || 4) + '" maxlength="' + safe(field.maxlength || 1200) + '" placeholder="' + safe(field.placeholder || "") + '" ' + required + '>' + safe(field.value || "") + '</textarea>'
            : '<input id="' + safe(field.name) + '" name="' + safe(field.name) + '" type="' + safe(field.type || "text") + '" value="' + (field.type === "file" ? "" : safe(field.value || "")) + '" placeholder="' + safe(field.placeholder || "") + '" ' + (field.type === "file" ? 'accept="' + safe(field.accept || "") + '"' : (field.min ? 'min="' + field.min + '"' : "")) + ' ' + required + '>' + (field.type === "file" ? '<small class="field-hint">' + safe(field.hint || "Optional. You can add this later.") + '</small>' : '');
      return '<div class="form-field"><label for="' + safe(field.name) + '">' + safe(field.label) + '</label>' + control + '</div>';
    }).join("") + '<div class="form-actions"><button type="button" class="secondary" id="cancelModal">Cancel</button><button class="primary" type="submit">Save record</button></div></form>';
    modal.classList.add("open");
    const propertyPhotoInput = $("propertyPhotos");
    if (propertyPhotoInput) {
      propertyPhotoInput.addEventListener("change", () => {
        const files = Array.from(propertyPhotoInput.files || []);
        const title = $("propertyPhotosTitle");
        const hint = $("propertyPhotosHint");
        const preview = $("propertyPhotosPreview");
        if (files.length > 10) {
          propertyPhotoInput.value = "";
          toast("Choose up to 10 property photos.");
          return;
        }
        const invalid = files.find(file => !["image/jpeg","image/png","image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024);
        if (invalid) {
          propertyPhotoInput.value = "";
          toast("Choose JPG, PNG or WebP photos under 5 MB each.");
          return;
        }
        preview.replaceChildren();
        if (!files.length) {
          preview.textContent = "＋";
          title.textContent = "Tap to add property photos";
          hint.textContent = "Optional · Add up to 10 photos · 5 MB each";
          return;
        }
        files.slice(0, 4).forEach(file => {
          const reader = new FileReader();
          reader.onload = () => {
            const image = document.createElement("img");
            image.src = String(reader.result);
            image.alt = "Selected property preview";
            preview.append(image);
          };
          reader.readAsDataURL(file);
        });
        title.textContent = files.length + " property photo" + (files.length === 1 ? "" : "s") + " selected";
        hint.textContent = "You can add more than three photos for a fuller gallery.";
      });
    }
    $("cancelModal").addEventListener("click", closeModal);
    $("recordForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      if (!form.reportValidity()) return;
      const data = Object.fromEntries(new FormData(form).entries());
      const photoInput = form.querySelector('[name="propertyPhotos"]');
      if (photoInput) data.propertyPhotos = Array.from(photoInput.files || []);
      const submitButton = form.querySelector('button[type="submit"]');
      const originalButtonText = submitButton ? submitButton.innerHTML : "";
      if (submitButton) {
        submitButton.disabled = true;
        submitButton.classList.add("is-loading");
        submitButton.innerHTML = '<span class="button-spinner" aria-hidden="true"></span> Saving…';
      }
      try {
        await onSave(data);
        closeModal();
      } catch (error) {
        if (submitButton) {
          submitButton.disabled = false;
          submitButton.classList.remove("is-loading");
          submitButton.innerHTML = originalButtonText;
        }
        toast(error.message || "Could not save this record.");
      }
    });
  }

  function readPropertyPhoto(file) {
    if (!file || !file.size) return Promise.resolve("");
    if (!file.type.startsWith("image/")) return Promise.reject(new Error("Please choose an image file."));
    if (file.size > 5 * 1024 * 1024) return Promise.reject(new Error("Please choose an image smaller than 5 MB."));
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("The selected photo could not be read. Please try another image."));
      reader.readAsDataURL(file);
    });
  }

  function addProperty() {
    openForm("Add a property",[
      {name:"name",label:"Apartment / property name",placeholder:"e.g. Greenview Apartments"},
      {name:"location",label:"Location",placeholder:"Town, estate or road"},
      {name:"unitCount",label:"Number of units in this apartment",type:"number",min:1,placeholder:"e.g. 24"},
      {name:"monthlyRent",label:"Standard monthly rent per unit (KSh)",type:"number",min:1,placeholder:"e.g. 12000"},
      {name:"propertyPhotos",label:"Property photos",type:"file",required:false,accept:"image/jpeg,image/png,image/webp",hint:"Optional. Upload up to 10 photos; we recommend at least three. Nova's default photo is used if you skip this."},
      {name:"saleStatus",label:"Would you also like to advertise this property for sale?",options:["Not for sale","For sale"],required:false},
      {name:"askingPrice",label:"Sale asking price (KSh)",type:"number",min:1,required:false,placeholder:"Enter asking price if for sale"},
      {name:"saleDescription",label:"Sale details",type:"textarea",rows:3,maxlength:1200,required:false,placeholder:"Optional details for interested buyers"}
    ],async (data) => {
      if (!portfolioToken) throw new Error("Your session is not ready. Please sign in again.");
      const unitCount = Number(data.unitCount);
      if (!Number.isInteger(unitCount) || unitCount < 1 || unitCount > 500) throw new Error("Enter a valid unit count between 1 and 500.");
      const monthlyRent = Number(data.monthlyRent);
      if (!Number.isFinite(monthlyRent) || monthlyRent <= 0) throw new Error("Enter the standard monthly rent for each unit.");
      const photos = Array.isArray(data.propertyPhotos) ? data.propertyPhotos.filter(file => file && file.size) : [];
      if (photos.length > 10) throw new Error("Choose up to 10 property photos.");
      const propertyPhotoKeys = [];
      const propertyPhotoTypes = [];
      for (const photo of photos) {
        if (!["image/jpeg","image/png","image/webp"].includes(photo.type) || photo.size > 5 * 1024 * 1024) {
          throw new Error("Choose JPG, PNG or WebP property photos under 5 MB each.");
        }
        const uploadRequest = await fetch("/api/profile-photo", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + portfolioToken },
          body: JSON.stringify({ purpose: "property", contentType: photo.type, size: photo.size })
        });
        const uploadDetails = await uploadRequest.json().catch(() => ({}));
        if (!uploadRequest.ok) throw new Error(uploadDetails.error || "Could not prepare a property photo upload.");
        const upload = await fetch(uploadDetails.uploadUrl, { method: "PUT", headers: { "Content-Type": photo.type }, body: photo });
        if (!upload.ok) throw new Error("A property photo could not be uploaded. Please try again.");
        propertyPhotoKeys.push(uploadDetails.key);
        propertyPhotoTypes.push(uploadDetails.contentType);
      }
      const saleEnabled = data.saleStatus === "For sale";
      const askingPrice = saleEnabled ? Number(data.askingPrice) : null;
      if (saleEnabled && (!Number.isFinite(askingPrice) || askingPrice <= 0)) throw new Error("Enter the asking price for this sale listing.");
      const response = await fetch("/api/portfolio", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + portfolioToken },
        body: JSON.stringify({
          type: "property",
          name: data.name.trim(),
          location: data.location.trim(),
          unitCount,
          monthlyRent,
          propertyPhotoKeys,
          propertyPhotoTypes,
          saleEnabled,
          askingPrice,
          saleDescription: data.saleDescription || ""
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not save this property.");
      await loadPortfolio(portfolioToken);
      toast("Property saved to your Nova account.");
    });
  }

  function managePropertySale(property) {
    const saleEnabledFirst = property.saleEnabled;
    openForm(property.saleEnabled ? "Manage property sale listing" : "List property for sale",[
      {name:"saleStatus",label:"Sale listing status",options:saleEnabledFirst ? ["For sale","Not for sale"] : ["Not for sale","For sale"],required:false},
      {name:"askingPrice",label:"Asking price (KSh)",type:"number",min:1,required:false,value:property.askingPrice || ""},
      {name:"saleDescription",label:"Sale details",type:"textarea",rows:4,maxlength:1200,required:false,value:property.saleDescription || "",placeholder:"Describe the property for interested buyers"}
    ],async data => {
      const saleEnabled = data.saleStatus === "For sale";
      const askingPrice = saleEnabled ? Number(data.askingPrice) : null;
      if (saleEnabled && (!Number.isFinite(askingPrice) || askingPrice <= 0)) throw new Error("Enter a valid asking price.");
      const response = await fetch("/api/portfolio", {
        method:"POST",
        headers:{"Content-Type":"application/json",Authorization:"Bearer "+portfolioToken},
        body:JSON.stringify({type:"sale",propertyId:property.id,saleEnabled,askingPrice,saleDescription:data.saleDescription || ""})
      });
      const result = await response.json().catch(()=>({}));
      if (!response.ok) throw new Error(result.error || "Could not update the sale listing.");
      await loadPortfolio(portfolioToken);
      toast(saleEnabled ? "Property sale listing updated." : "Property removed from sale listings.");
    });
  }

  function manageVacancyListing(unit) {
    openForm(unit.vacancyPublished ? "Edit public vacancy" : "Publish vacant unit", [
      {name:"headline",label:"Listing headline",placeholder:"e.g. Bright two-bedroom apartment in Njoro",value:unit.vacancyHeadline},
      {name:"description",label:"Describe the home",type:"textarea",rows:5,maxlength:1200,placeholder:"Mention key features, access, nearby facilities and viewing arrangements.",value:unit.vacancyDescription}
    ], async (data) => {
      if (!portfolioToken) throw new Error("Your session is not ready. Please sign in again.");
      const response = await fetch("/api/portfolio", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + portfolioToken },
        body: JSON.stringify({type:"vacancy",unitId:unit.recordId,headline:data.headline.trim(),description:data.description.trim(),published:true})
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not publish this vacancy.");
      await loadPortfolio(portfolioToken);
      toast("Your vacancy is now published for regular users to discover.");
    });
  }

  function addUnit() {
    if (!state.properties.length) return toast("Add a property before adding units.");
    const propertyOptions = state.properties.map((property) => property.name + " — " + property.location);
    openForm("Add a unit",[
      {name:"unitNumber",label:"Unit number",placeholder:"e.g. A-04"},
      {name:"property",label:"Property",options:propertyOptions},
      {name:"monthlyRent",label:"Monthly rent (KES)",type:"number",min:1},
      {name:"bedrooms",label:"Bedrooms (optional)",type:"number",min:0,required:false}
    ],async (data) => {
      if (!portfolioToken) throw new Error("Your session is not ready. Please sign in again.");
      const property = state.properties.find((item) => data.property === item.name + " — " + item.location);
      if (!property) throw new Error("Choose a valid property from your portfolio.");
      const response = await fetch("/api/portfolio", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + portfolioToken },
        body: JSON.stringify({
          type: "unit",
          propertyId: property.id,
          unitNumber: data.unitNumber.trim(),
          monthlyRent: Number(data.monthlyRent),
          bedrooms: data.bedrooms
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not save this unit.");
      const subscriptionResponse = await fetch("/api/subscriptions", {
        headers: { Authorization: "Bearer " + portfolioToken }
      });
      const subscriptionData = await subscriptionResponse.json().catch(() => ({}));
      if (subscriptionResponse.ok && subscriptionData.subscription && !subscriptionData.subscription.access_allowed) {
        toast("Your first unit is saved. A subscription is now required to continue.");
        window.setTimeout(() => window.location.reload(), 900);
        return;
      }
      await loadPortfolio(portfolioToken);
      toast("Unit saved to your Nova account.");
    });
  }

  document.addEventListener("click",(event) => {
    const saleManageButton = event.target.closest("[data-property-sale]");
    if (saleManageButton) {
      const property = state.properties.find(item => item.id === saleManageButton.dataset.propertySale);
      if (property) managePropertySale(property);
      return;
    }
    const vacancyButton = event.target.closest("[data-vacancy]");
    if (vacancyButton) {
      const unit = state.units.find(item => item.recordId === vacancyButton.dataset.vacancy);
      if (unit) manageVacancyListing(unit);
      return;
    }
    const unpublishButton = event.target.closest("[data-unpublish-vacancy]");
    if (unpublishButton) {
      if (!window.confirm("Remove this vacancy from public search?")) return;
      unpublishButton.disabled = true;
      fetch("/api/portfolio", {
        method:"POST",
        headers:{"Content-Type":"application/json",Authorization:"Bearer "+portfolioToken},
        body:JSON.stringify({type:"vacancy",unitId:unpublishButton.dataset.unpublishVacancy,published:false})
      }).then(async response => {
        const result=await response.json().catch(()=>({}));
        if(!response.ok) throw new Error(result.error||"Could not unpublish this vacancy.");
        await loadPortfolio(portfolioToken);
        toast("Vacancy removed from public search.");
      }).catch(error=>{unpublishButton.disabled=false;toast(error.message);});
      return;
    }
    const removeAssignment = event.target.closest("[data-remove-assignment]");
    if (removeAssignment) {
      if (!window.confirm("Remove this caretaker's access to the assigned property?")) return;
      removeAssignment.disabled = true;
      fetch("/api/caretaker-invitations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + portfolioToken },
        body: JSON.stringify({ assignmentId: removeAssignment.dataset.removeAssignment })
      }).then(async response => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || "Could not remove caretaker access.");
        await loadCaretakers();
        toast("Caretaker access removed.");
      }).catch(error => { removeAssignment.disabled = false; toast(error.message); });
      return;
    }
    const revokeInvite = event.target.closest("[data-revoke-invite]");
    if (revokeInvite) {
      if (!window.confirm("Revoke this caretaker invitation? The link will stop working.")) return;
      fetch("/api/caretaker-invitations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + portfolioToken },
        body: JSON.stringify({ invitationId: revokeInvite.dataset.revokeInvite })
      }).then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || "Could not revoke the invitation.");
        await loadCaretakers();
        toast("Caretaker invitation revoked.");
      }).catch((error) => toast(error.message));
      return;
    }
    const nav = event.target.closest("[data-page]");
    if (nav) { go(nav.dataset.page); return; }
    const jump = event.target.closest("[data-go]");
    if (jump) { go(jump.dataset.go); return; }
const confirmButton = event.target.closest("[data-confirm]");
    if (confirmButton) {
      const item = state.remittances.find(report => report.id === confirmButton.dataset.confirm);
      if (item && item.status === "Pending" && window.confirm("Confirm that you independently received " + money(item.amount) + " from " + item.caretaker + "?")) {
        confirmButton.disabled = true;
        fetch("/api/landlord-finances", {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + portfolioToken },
          body: JSON.stringify({ reportId: item.id, status: "confirmed" })
        }).then(async response => {
          const result = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(result.error || "Could not confirm receipt.");
          await loadLandlordFinances();
          render();
          toast("Receipt confirmation saved.");
        }).catch(error => { confirmButton.disabled = false; toast(error.message); });
      }
    }
  });

  document.addEventListener("click", async event => {
    const button = event.target.closest("[data-service-update]");
    if (!button) return;
    const card = button.closest(".caretaker-service-card");
    const select = card?.querySelector("select");
    const notes = card?.querySelector("input");
    if (!select) return;
    button.disabled = true;
    try {
      const response = await fetch("/api/service-requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + portfolioToken },
        body: JSON.stringify({ requestId: button.dataset.serviceUpdate, status: select.value, resolutionNotes: notes?.value || "" })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not update the service request.");
      await loadServiceRequests();
      toast("Service request updated.");
    } catch (error) {
      toast(error.message);
      button.disabled = false;
    }
  });

  $("addProperty")?.addEventListener("click",addProperty);
  $("addProperty2")?.addEventListener("click",addProperty);
  $("addUnit")?.addEventListener("click",addUnit);
  $("unitSearch")?.addEventListener("input",render);
  $("statusFilter")?.addEventListener("change",render);
  $("inviteCaretaker")?.addEventListener("click",() => {
    if (!state.properties.length) return toast("Add a property before inviting a caretaker.");
    const propertyOptions = state.properties.map((property) => property.name + " — " + property.location);
    openForm("Invite a caretaker",[
      {name:"email",label:"Caretaker email address",type:"email",placeholder:"caretaker@example.com"},
      {name:"name",label:"Caretaker full name (optional)",required:false,placeholder:"Full name"},
      {name:"property",label:"Assign to property",options:propertyOptions}
    ],async (data) => {
      if (!portfolioToken) throw new Error("Your session is not ready. Please sign in again.");
      const property = state.properties.find((item) => data.property === item.name + " — " + item.location);
      if (!property) throw new Error("Choose a property in your portfolio.");
      const response = await fetch("/api/caretaker-invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + portfolioToken },
        body: JSON.stringify({ email: data.email.trim(), fullName: data.name.trim(), propertyId: property.id })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not create the invitation.");
      const inviteUrl = new URL(result.invitePath, window.location.origin).href;
      try {
        await navigator.clipboard.writeText(inviteUrl);
        toast("Invitation link copied. Send it to " + data.email.trim() + ".");
      } catch (error) {
        window.prompt("Copy this caretaker invitation link:", inviteUrl);
      }
      await loadCaretakers();
    });
  });
  $("menuBtn")?.addEventListener("click",() => $("sidebar")?.classList.toggle("open"));
  $("closeModal")?.addEventListener("click",closeModal);
  $("modal")?.addEventListener("click",(event) => { if (event.target === $("modal")) closeModal(); });
  $("notifyBtn")?.addEventListener("click",() => toast(state.remittances.filter(item=>item.status==="Pending").length ? "Open the remittance register to review pending receipts." : "There are no pending remittance confirmations."));

  // Fixed Nova brand theme across all workspaces; no light/dark switching.
  document.body.removeAttribute("data-theme");
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) themeMeta.setAttribute("content", "#080B0A");

  render();
});
