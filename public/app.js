const $ = (id) => document.getElementById(id);
const names = ["Bhagyalakshmi","Geeta","Gopal","Jayanthi","Lakshmi","Malathi","Narasimha","Nirmala","Satyanarayana","Sumitramma","Venkatesh"];
const colourMeta = {
  // The unrotated wheel has RED at the top, BLUE at the right,
  // GREEN at the bottom and YELLOW at the left. These are the
  // clockwise rotations required to bring each sector to the top pointer.
  RED: { emoji:"❤️", cls:"red", angle:0 },
  BLUE: { emoji:"💙", cls:"blue", angle:270 },
  GREEN: { emoji:"💚", cls:"green", angle:180 },
  YELLOW: { emoji:"💛", cls:"yellow", angle:90 }
};
let selectedName = "";
let spinning = false;
let currentRotation = 0;

function show(id) {
  document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
  $(id).classList.add("active");
  window.scrollTo({top:0, behavior:"smooth"});
}
async function api(url, options={}) {
  const response = await fetch(url, { credentials:"same-origin", headers:{"Content-Type":"application/json", ...(options.headers||{})}, ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) { const error = new Error(data.error || "Something went wrong."); error.status=response.status; error.data=data; throw error; }
  return data;
}
function populateNames() {
  names.forEach(name => { const option=document.createElement("option"); option.value=name; option.textContent=name; $("nameSelect").append(option); });
}
$("startBtn").addEventListener("click", () => show("choose"));
document.querySelectorAll("[data-go]").forEach(btn => btn.addEventListener("click", () => show(btn.dataset.go)));
$("nameSelect").addEventListener("change", async e => {
  selectedName=e.target.value; $("revealBtn").disabled=!selectedName; $("nameMessage").textContent="";
  if (!selectedName) return;
  try {
    const data=await api(`/api/participant/${encodeURIComponent(selectedName)}`);
    if (data.alreadySpun) $("nameMessage").textContent=`You've already been sorted into ${data.colour}! ${colourMeta[data.colour].emoji}`;
    else $("nameMessage").textContent="Lovely! Let's get you sorted. ✨";
  } catch(err) { $("nameMessage").textContent=err.message; }
});
$("revealBtn").addEventListener("click", async () => {
  if (!selectedName) return;
  try {
    const data=await api(`/api/participant/${encodeURIComponent(selectedName)}`);
    if (data.alreadySpun) { show("wheelView"); displayExisting(data.colour); return; }
    $("wheelGreeting").textContent=`A little suspense for ${selectedName}…`;
    $("result").innerHTML=""; $("spinBtn").classList.remove("hidden"); $("spinBtn").disabled=false;
    $("wheelHint").textContent="The wheel knows your team. Let's see!";
    currentRotation=0;
    $("wheel").style.transition="none"; $("wheel").style.transform="rotate(0deg)";
    void $("wheel").offsetWidth; $("wheel").style.transition="";
    show("wheelView");
  } catch(err) { $("nameMessage").textContent=err.message; }
});
function displayExisting(colour) {
  const meta=colourMeta[colour];
  currentRotation=meta.angle;
  $("wheel").style.transition="none"; $("wheel").style.transform=`rotate(${meta.angle}deg)`;
  $("spinBtn").classList.add("hidden");
  $("wheelHint").textContent="Your colour is already locked in.";
  $("result").innerHTML=`<div class="big-emoji">${meta.emoji}</div><h3>You're Team ${colour}!</h3><p>Your team is decided. No second spins 😉</p>`;
  $("backToNames").classList.remove("hidden");
}
$("backToNames").addEventListener("click", () => { $("nameSelect").value=""; selectedName=""; $("nameMessage").textContent=""; show("choose"); });
$("spinBtn").addEventListener("click", async () => {
  if (spinning || !selectedName) return;
  spinning=true; $("spinBtn").disabled=true; $("wheelHint").textContent="And the wheel is spinning… ✨";
  $("result").innerHTML="";
  try {
    // Server saves the result before it is returned. The animation then lands on that exact result.
    const data=await api("/api/spin",{method:"POST",body:JSON.stringify({name:selectedName})});
    const meta=colourMeta[data.colour];
    const target=meta.angle;
    const fullTurns=5 + Math.floor(Math.random()*3);
    currentRotation += fullTurns*360 + ((target - (currentRotation%360) + 360)%360);
    $("wheel").style.transform=`rotate(${currentRotation}deg)`;
    window.setTimeout(() => {
      $("spinBtn").classList.add("hidden");
      $("wheelHint").textContent="Your colour is locked in. No second spins! 😉";
      $("result").innerHTML=`<div class="big-emoji">${meta.emoji}</div><h3>YAY! You're Team ${data.colour}!</h3><p>Your New Year squad awaits you!</p>`;
      $("backToNames").classList.remove("hidden"); spinning=false;
    },4500);
  } catch(err) {
    if (err.status===409 && err.data && err.data.colour) {
      displayExisting(err.data.colour);
    } else {
      $("wheelHint").textContent=err.message;
      $("spinBtn").disabled=false;
    }
    spinning=false;
  }
});

const adminMode = new URLSearchParams(location.search).get("admin")==="1";
if (adminMode) show("adminLogin");
$("loginForm").addEventListener("submit", async e => {
  e.preventDefault(); $("loginError").textContent="";
  try { await api("/api/admin/login",{method:"POST",body:JSON.stringify({password:$("adminPassword").value})}); $("adminPassword").value=""; show("dashboard"); await loadDashboard(); }
  catch(err) { $("loginError").textContent=err.message; }
});
async function loadDashboard() {
  try {
    const data=await api("/api/admin/state");
    $("assignedStat").textContent=`${data.assigned}/${data.total}`;
    $("remainingStat").textContent=data.remaining;
    $("statusStat").textContent=data.complete?"Complete! 🎉":"In progress";
    for (const colour of ["RED","BLUE","GREEN"]) {
      const key=colour.toLowerCase(), list=$(key+"List");
      $(key+"Count").textContent=`${data.teams[colour].length}/${data.teamSizes[colour]} members`;
      list.innerHTML="";
      if (!data.teams[colour].length) { const li=document.createElement("li"); li.className="empty"; li.textContent="Waiting for the first spin…"; list.append(li); }
      data.teams[colour].forEach(name => { const li=document.createElement("li"); li.textContent=name; list.append(li); });
    }
    $("yellowCount").textContent=`${data.teams.YELLOW.length}/${data.teamSizes.YELLOW} members`;
    $("yellowList").innerHTML="";
    if (!data.teams.YELLOW.length) {
      const li=document.createElement("li");
      li.className="empty";
      li.textContent="Waiting for the first spin…";
      $("yellowList").append(li);
    }
    data.teams.YELLOW.forEach(name => {
      const li=document.createElement("li");
      li.textContent=name;
      $("yellowList").append(li);
    });
    $("updatedAt").textContent=`Last updated: ${new Date(data.updatedAt).toLocaleString()}`;
  } catch(err) { if (err.status===401) show("adminLogin"); else alert(err.message); }
}
$("logoutBtn").addEventListener("click", async () => { try { await api("/api/admin/logout",{method:"POST"}); } catch(_) {} show("adminLogin"); });
$("resetBtn").addEventListener("click", async () => {
  const confirmed=window.confirm("Reset all 11 adult assignments? Everyone will be able to spin again, and a fresh random allocation across all four colours will be created.");
  if (!confirmed) return;
  try { await api("/api/admin/reset",{method:"POST"}); await loadDashboard(); alert("All assignments have been reset. A fresh draw is ready!"); }
  catch(err) { alert(err.message); }
});
if (adminMode) {
  // Login page is shown immediately; after login the admin dashboard refreshes periodically.
}
setInterval(() => { if ($("dashboard").classList.contains("active")) loadDashboard(); }, 5000);
populateNames();