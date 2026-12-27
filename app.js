document.addEventListener("DOMContentLoaded", () => {
  const $ = (id) => document.getElementById(id);
  const state = {
    properties: [
      {name:"Maple Court",location:"Nakuru · Section 58",units:16,occupied:14,caretaker:"John Kamau",tone:"blue"},
      {name:"Sunrise Apartments",location:"Nakuru · Free Area",units:20,occupied:18,caretaker:"Mary Wambui",tone:"violet"},
      {name:"Hillview Residences",location:"Njoro · Egerton Road",units:12,occupied:10,caretaker:"John Kamau",tone:"green"}
    ],
    units: [
      {id:"A-01",building:"Maple Court",tenant:"Grace Wanjiku",rent:12500,paid:12500,status:"Paid",phone:"0712 345 678"},
      {id:"A-02",building:"Maple Court",tenant:"Brian Otieno",rent:12500,paid:5000,status:"Partial",phone:"0722 184 390"},
      {id:"A-03",building:"Maple Court",tenant:"Vacant",rent:12500,paid:0,status:"Vacant",phone:"—"},
      {id:"B-01",building:"Sunrise Apartments",tenant:"Mercy Njeri",rent:9500,paid:9500,status:"Paid",phone:"0701 224 890"},
      {id:"B-02",building:"Sunrise Apartments",tenant:"Peter Mwangi",rent:9500,paid:0,status:"Overdue",phone:"0790 441 235"},
      {id:"B-03",building:"Sunrise Apartments",tenant:"Ann Chebet",rent:9500,paid:0,status:"Overdue",phone:"0718 664 210"},
      {id:"C-01",building:"Hillview Residences",tenant:"Samuel Kiptoo",rent:15000,paid:15000,status:"Paid",phone:"0728 115 904"},
      {id:"C-02",building:"Hillview Residences",tenant:"Lydia Achieng",rent:15000,paid:0,status:"Overdue",phone:"0708 992 011"}
    ],
    payments: [
      {ref:"NOVA-8421",tenant:"Grace Wanjiku",unit:"A-01",building:"Maple Court",date:"27 Dec 2026",by:"John Kamau",amount:12500,status:"Recorded"},
      {ref:"NOVA-8418",tenant:"Brian Otieno",unit:"A-02",building:"Maple Court",date:"26 Dec 2026",by:"John Kamau",amount:5000,status:"Partial"},
      {ref:"NOVA-8402",tenant:"Mercy Njeri",unit:"B-01",building:"Sunrise Apartments",date:"25 Dec 2026",by:"Mary Wambui",amount:9500,status:"Recorded"}
    ],
    remittances: [
      {building:"Maple Court",caretaker:"John Kamau",amount:52000,date:"27 Dec 2026",ref:"REM-2701",status:"Pending"},
      {building:"Sunrise Apartments",caretaker:"Mary Wambui",amount:32000,date:"26 Dec 2026",ref:"REM-2602",status:"Pending"},
      {building:"Hillview Residences",caretaker:"John Kamau",amount:48000,date:"22 Dec 2026",ref:"REM-2203",status:"Confirmed"}
    ]
  };

  const money = (amount) => new Intl.NumberFormat("en-KE",{style:"currency",currency:"KES",maximumFractionDigits:0}).format(amount);
  const safe = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
  let toastTimer;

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
    return '<article class="property-card"><div class="property-card-top">' + (property.image ? '<img class="property-photo" src="' + property.image + '" alt="' + safe(property.name) + ' property photo">' : '') + '<span class="building-icon ' + safe(property.tone) + '">⌂</span><span class="pill pending">Active</span></div><h3>' + safe(property.name) + '</h3><p>' + safe(property.location) + '</p><div class="property-metrics"><div><b>' + property.units + '</b><small>Total units</small></div><div><b>' + property.occupied + '</b><small>Occupied</small></div><div><b>' + (property.units-property.occupied) + '</b><small>Vacant</small></div></div><div class="property-progress"><i style="width:' + occupancy + '%"></i></div><div class="property-bottom"><span>' + occupancy + '% occupancy</span><span>● ' + safe(property.caretaker || "Unassigned") + '</span></div></article>';
  }

  function unitRow(unit) {
    return '<tr><td><strong>' + safe(unit.id) + '</strong><small>' + safe(unit.building) + '</small></td><td>' + safe(unit.tenant) + '<small>' + safe(unit.phone || "") + '</small></td><td>' + money(unit.rent) + '</td><td>' + money(unit.paid) + '</td><td>' + statusPill(unit.status) + '</td><td><button class="table-action" data-pay="' + safe(unit.id) + '" data-building="' + safe(unit.building) + '">Record</button></td></tr>';
  }

  function render() {
    const cards = state.properties.map(propertyCard).join("");
    if ($("propertyCards")) $("propertyCards").innerHTML = cards;
    if ($("allProperties")) $("allProperties").innerHTML = cards;
    if ($("propertyCount")) $("propertyCount").textContent = state.properties.length;

    const search = ($("unitSearch")?.value || "").toLowerCase();
    const filter = $("statusFilter")?.value || "All statuses";
    const visibleUnits = state.units.filter((unit) => (filter === "All statuses" || unit.status === filter) && [unit.id,unit.building,unit.tenant].join(" ").toLowerCase().includes(search));
    const rows = visibleUnits.map(unitRow).join("") || '<tr><td colspan="6">No matching units found.</td></tr>';
    if ($("unitRows")) $("unitRows").innerHTML = rows;
    if ($("recentRows")) $("recentRows").innerHTML = state.units.slice(0,5).map(unitRow).join("");

    if ($("paymentRows")) $("paymentRows").innerHTML = state.payments.map((payment) => '<tr><td><strong>' + safe(payment.ref) + '</strong></td><td>' + safe(payment.tenant) + '<small>' + safe(payment.unit) + ' · ' + safe(payment.building) + '</small></td><td>' + safe(payment.date) + '</td><td>' + safe(payment.by) + '</td><td><strong>' + money(payment.amount) + '</strong></td><td>' + statusPill(payment.status) + '</td></tr>').join("");

    if ($("remittanceRows")) $("remittanceRows").innerHTML = state.remittances.map((item,index) => '<tr><td>' + safe(item.building) + '</td><td>' + safe(item.caretaker) + '</td><td><strong>' + money(item.amount) + '</strong></td><td>' + safe(item.date) + '</td><td>' + safe(item.ref) + '</td><td>' + (item.status === "Pending" ? '<button class="table-action" data-confirm="' + index + '">Confirm received</button>' : statusPill("Confirmed")) + '</td></tr>').join("");

    if ($("caretakerRows")) {
      $("caretakerRows").innerHTML = [["John Kamau","0711 203 884","Maple Court, Hillview Residences"],["Mary Wambui","0720 551 920","Sunrise Apartments"]].map((person) => '<div class="user-row"><div class="avatar">' + person[0].split(" ").map((part) => part[0]).join("") + '</div><div><b>' + safe(person[0]) + '</b><small>' + safe(person[1]) + ' · ' + safe(person[2]) + '</small></div>' + statusPill("Active") + '</div>').join("");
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
      const control = field.options
        ? '<select id="' + safe(field.name) + '" name="' + safe(field.name) + '" ' + required + '>' + field.options.map((option) => '<option value="' + safe(option) + '">' + safe(option) + '</option>').join("") + '</select>'
        : '<input id="' + safe(field.name) + '" name="' + safe(field.name) + '" type="' + safe(field.type || "text") + '" placeholder="' + safe(field.placeholder || "") + '" ' + (field.type === "file" ? 'accept="' + safe(field.accept || "") + '"' : (field.min ? 'min="' + field.min + '"' : "")) + ' ' + required + '>' + (field.type === "file" ? '<small class="field-hint">' + safe(field.hint || "Optional. You can add this later.") + '</small>' : '');
      return '<div class="form-field"><label for="' + safe(field.name) + '">' + safe(field.label) + '</label>' + control + '</div>';
    }).join("") + '<div class="form-actions"><button type="button" class="secondary" id="cancelModal">Cancel</button><button class="primary" type="submit">Save record</button></div></form>';
    modal.classList.add("open");
    $("cancelModal").addEventListener("click", closeModal);
    $("recordForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      if (!form.reportValidity()) return;
      const data = Object.fromEntries(new FormData(form).entries());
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
      {name:"name",label:"Property name",placeholder:"e.g. Greenview Apartments"},
      {name:"location",label:"Location",placeholder:"Town, estate or road"},
      {name:"units",label:"Number of units",type:"number",min:1},
      {name:"caretaker",label:"Caretaker",placeholder:"Caretaker name",required:false},
      {name:"photo",label:"Property photo (optional)",type:"file",accept:"image/*",required:false,hint:"Choose a JPG, PNG or other image from your device. Maximum 5 MB. You can skip this."}
    ],async (data) => {
      const image = await readPropertyPhoto(data.photo);
      state.properties.push({name:data.name.trim(),location:data.location.trim(),units:Number(data.units),occupied:0,caretaker:data.caretaker.trim() || "Unassigned",tone:"blue",image});
      render();
      toast(image ? "Property and photo added to this demo." : "Property added to this demo.");
    });
  }

  function addUnit() {
    if (!state.properties.length) return toast("Add a property before adding units.");
    openForm("Add a unit",[
      {name:"id",label:"Unit number",placeholder:"e.g. A-04"},
      {name:"building",label:"Property",options:state.properties.map((property) => property.name)},
      {name:"tenant",label:"Tenant name",placeholder:"Full name"},
      {name:"rent",label:"Monthly rent (KES)",type:"number",min:1}
    ],(data) => {
      state.units.push({id:data.id.trim(),building:data.building,tenant:data.tenant.trim(),rent:Number(data.rent),paid:0,status:"Unpaid",phone:"Not provided"});
      render();
      toast("Unit added to this demo.");
    });
  }

  function recordPayment(unit) {
    const eligible = state.units.filter((item) => item.status !== "Vacant");
    if (!eligible.length) return toast("Add a tenant unit before recording a payment.");
    const options = eligible.map((item) => item.id + " · " + item.building);
    openForm("Record rent payment",[
      {name:"unit",label:"Unit",options},
      {name:"amount",label:"Amount received (KES)",type:"number",min:1},
      {name:"method",label:"Payment method",options:["M-Pesa","Bank transfer","Cash","Other"]},
      {name:"reference",label:"Transaction reference",required:false,placeholder:"Optional reference"}
    ],(data) => {
      const [unitId,building] = data.unit.split(" · ");
      const selected = unit || state.units.find((item) => item.id === unitId && item.building === building);
      if (!selected) return toast("Unit could not be found.");
      const amount = Number(data.amount);
      if (!Number.isFinite(amount) || amount <= 0 || amount > selected.rent - selected.paid) return toast("Enter an amount up to the remaining rent balance.");
      selected.paid += amount;
      selected.status = selected.paid >= selected.rent ? "Paid" : "Partial";
      state.payments.unshift({ref:data.reference || "DEMO-" + Date.now().toString().slice(-6),tenant:selected.tenant,unit:selected.id,building:selected.building,date:new Date().toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"}),by:"Demo caretaker",amount,status:"Recorded"});
      render();
      toast("Payment recorded in this demo. No money was moved.");
    });
  }

  document.addEventListener("click",(event) => {
    const nav = event.target.closest("[data-page]");
    if (nav) { go(nav.dataset.page); return; }
    const jump = event.target.closest("[data-go]");
    if (jump) { go(jump.dataset.go); return; }
    const pay = event.target.closest("[data-pay]");
    if (pay) {
      const unit = state.units.find((item) => item.id === pay.dataset.pay && item.building === pay.dataset.building);
      recordPayment(unit);
      return;
    }
    const confirmButton = event.target.closest("[data-confirm]");
    if (confirmButton) {
      const item = state.remittances[Number(confirmButton.dataset.confirm)];
      if (item && item.status === "Pending" && window.confirm("Confirm that you independently received " + money(item.amount) + " from " + item.caretaker + "?")) {
        item.status = "Confirmed";
        render();
        toast("Remittance marked confirmed in this demo.");
      }
    }
  });

  $("addProperty")?.addEventListener("click",addProperty);
  $("addProperty2")?.addEventListener("click",addProperty);
  $("addUnit")?.addEventListener("click",addUnit);
  $("recordPayment")?.addEventListener("click",() => recordPayment(null));
  $("unitSearch")?.addEventListener("input",render);
  $("statusFilter")?.addEventListener("change",render);
  $("inviteCaretaker")?.addEventListener("click",() => openForm("Invite a caretaker",[
    {name:"name",label:"Full name"},
    {name:"phone",label:"Phone number",placeholder:"+254 7XX XXX XXX"},
    {name:"building",label:"Assigned property",options:state.properties.map((property) => property.name)}
  ],() => toast("Caretaker invitation captured in this demo. No message was sent.")));
  $("newRemittanceBtn")?.addEventListener("click",() => openForm("Submit remittance report",[
    {name:"building",label:"Property",options:state.properties.map((property) => property.name)},
    {name:"amount",label:"Amount remitted (KES)",type:"number",min:1},
    {name:"date",label:"Date",placeholder:"27 Dec 2026"},
    {name:"reference",label:"Transfer reference"}
  ],(data) => {
    state.remittances.unshift({building:data.building,caretaker:"Demo caretaker",amount:Number(data.amount),date:data.date,ref:data.reference,status:"Pending"});
    render();
    toast("Remittance report submitted for landlord review.");
  }));
  $("reviewClearance")?.addEventListener("click",() => openForm("Review tenant clearance",[
    {name:"decision",label:"Decision",options:["Keep pending — keys not returned","Approve after outstanding items are resolved","Request another inspection"]},
    {name:"note",label:"Review note",placeholder:"Add a decision note"}
  ],(data) => toast("Review decision saved in this demo: " + data.decision)));
  $("menuBtn")?.addEventListener("click",() => $("sidebar")?.classList.toggle("open"));
  $("closeModal")?.addEventListener("click",closeModal);
  $("modal")?.addEventListener("click",(event) => { if (event.target === $("modal")) closeModal(); });
  $("notifyBtn")?.addEventListener("click",() => toast("You have 2 remittances and 1 move-out request to review."));

  const themeToggle = $("themeToggle");
  function applyTheme(theme) {
    const dark = theme === "dark";
    document.body.dataset.theme = dark ? "dark" : "light";
    if (themeToggle) {
      themeToggle.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
      themeToggle.setAttribute("title", dark ? "Switch to light theme" : "Switch to dark theme");
      const icon = themeToggle.querySelector(".theme-icon");
      const label = themeToggle.querySelector(".theme-text");
      if (icon) icon.textContent = dark ? "☀" : "☾";
      if (label) label.textContent = dark ? "Light mode" : "Dark mode";
    }
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute("content", dark ? "#111827" : "#DDE3EC");
  }
  let savedTheme = "light";
  try { savedTheme = localStorage.getItem("nova-theme") || "light"; } catch (error) {}
  applyTheme(savedTheme);
  themeToggle?.addEventListener("click", () => {
    const nextTheme = document.body.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(nextTheme);
    try { localStorage.setItem("nova-theme", nextTheme); } catch (error) {}
  });

  render();
});
