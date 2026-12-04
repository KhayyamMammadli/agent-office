const projects=[
  {id:"all",name:"Bütün layihələr",icon:"AO"},
  {id:"acar",name:"Açar",icon:"AÇ"},
  {id:"axtar",name:"Axtar.az",icon:"AX"},
  {id:"asimos",name:"ASIMOS",icon:"AS"},
  {id:"adyarat",name:"AdYarat",icon:"AD"},
  {id:"youtube",name:"Bəs Niyə?",icon:"BN"}
];

let agents=[
  {name:"Baş koordinator",role:"Tapşırıqları bölür və nəticələri birləşdirir",project:"all",icon:"◈",status:"active",work:"3 iş aktiv"},
  {name:"Elan toplayıcı",role:"Yeni mülkiyyətçi elanlarını aşkarlayır",project:"acar",icon:"⌕",status:"active",work:"12 elan tapıldı"},
  {name:"Yoxlama agenti",role:"Təkrar, qiymət və məlumat uyğunluğunu yoxlayır",project:"acar",icon:"✓",status:"active",work:"5 yoxlama"},
  {name:"Dərc agenti",role:"Təsdiqlənmiş elanları sistemə əlavə edir",project:"acar",icon:"↗",status:"waiting",work:"Təsdiq gözləyir"},
  {name:"Kod agenti",role:"Repository-ni analiz edir, düzəliş və test hazırlayır",project:"axtar",icon:"</>",status:"active",work:"Build işləyir"},
  {name:"Vakansiya moderatoru",role:"Vakansiyaları və biznes profillərini yoxlayır",project:"asimos",icon:"◎",status:"waiting",work:"4 müraciət"},
  {name:"Video prodüser",role:"Ssenari, səs və video iş axınını idarə edir",project:"youtube",icon:"▶",status:"active",work:"Ssenari hazırlanır"},
  {name:"Analitik",role:"Nəticələri ölçür və gündəlik report hazırlayır",project:"all",icon:"▥",status:"off",work:"18:00-da başlayır"}
];

const storedAgents=localStorage.getItem("agent-office-agents");
if(storedAgents){try{agents=JSON.parse(storedAgents)}catch{}}
const saveAgents=()=>localStorage.setItem("agent-office-agents",JSON.stringify(agents));
const errorReports=[
  {agent:"Elan toplayıcı",title:"Eyni elan iki dəfə götürüldü",detail:"Telefon və şəkil oxşarlığı gec yoxlanıldığı üçün təkrar elan növbəyə düşüb.",time:"Bu gün 18:42",action:"Yenidən yoxlama qaydası tətbiq edildi"},
  {agent:"Dərc agenti",title:"Telegram paylaşımı uğursuz oldu",detail:"Şəkil ölçüsü limitə uyğun olmadığı üçün paylaşım dayandırılıb.",time:"Bu gün 17:15",action:"Direktor təsdiqi gözlənilir"}
];

const officePositions={
  "Elan toplayıcı":{x:10,y:29,move:true},"Yoxlama agenti":{x:25,y:30},
  "Baş koordinator":{x:58,y:29},"Video prodüser":{x:76,y:30,move:true},
  "Dərc agenti":{x:16,y:76,move:true},"Kod agenti":{x:31,y:77},
  "Vakansiya moderatoru":{x:63,y:76},"Analitik":{x:80,y:77}
};

let tasks=[
  {title:"Yeni elanları mülkiyyətçi ehtimalına görə sırala",project:"Açar",status:"running",label:"İşləyir",progress:68,agent:"Elan toplayıcı"},
  {title:"5 elanın media və məlumat yoxlaması",project:"Açar",status:"approval",label:"Təsdiq lazımdır",progress:100,agent:"Yoxlama agenti"},
  {title:"Mobil tətbiqin açılma problemini analiz et",project:"Axtar.az",status:"running",label:"İşləyir",progress:42,agent:"Kod agenti"},
  {title:"Günün agent fəaliyyət reportu",project:"Bütün layihələr",status:"done",label:"Tamamlandı",progress:100,agent:"Analitik"}
];

const activities=[
  ["Yoxlama tamamlandı","Açar · 5 elan təsdiqə hazırdır","2 dəq"],
  ["Yeni tapşırıq başladı","Axtar.az · mobil build analizi","7 dəq"],
  ["Agent model dəyişdi","Claude → OpenAI ehtiyat rejimi","18 dəq"],
  ["Report yaradıldı","Gündəlik əməliyyat xülasəsi","32 dəq"],
  ["Limit xəbərdarlığı","Aylıq AI büdcəsinin 31%-i istifadə olunub","1 saat"]
];

let selected="all";
let provider="auto";
const $=s=>document.querySelector(s);

function setSidebar(open){document.body.classList.toggle("sidebar-open",open);localStorage.setItem("agent-office-sidebar",open?"open":"closed")}
async function runRealAgent(agent,task,selectedProvider="auto"){
  const response=await fetch("/api/agent/run",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({agentName:agent.name,role:agent.role,project:projectName(agent.project),task,provider:selectedProvider})});
  const data=await response.json().catch(()=>({ok:false,error:"Server cavabı oxunmadı"}));
  if(!response.ok||!data.ok)throw new Error(data.error||"AI xətası");
  return data;
}
function showResult(agent){$("#resultTitle").textContent=`${agent.name} · nəticə`;$("#resultMeta").textContent=`${agent.resultProvider||"AI"} · ${agent.resultModel||"model"}`;$("#resultText").textContent=agent.result||"Nəticə yoxdur";$("#resultDialog").showModal()}

function projectName(id){return projects.find(p=>p.id===id)?.name||id}

function renderNav(){
  $("#projectNav").innerHTML=`<p class="nav-label">LAYİHƏLƏR</p>`+projects.map(p=>`<button class="project-button ${selected===p.id?"active":""}" data-project="${p.id}"><span class="project-icon">${p.icon}</span><span>${p.name}</span>${p.id!=="all"?`<em>${agents.filter(a=>a.project===p.id).length}</em>`:""}</button>`).join("");
  document.querySelectorAll("[data-project]").forEach(b=>b.onclick=()=>{selected=b.dataset.project;render();});
}

function renderAgents(){
  const visible=agents.filter(a=>selected==="all"||a.project===selected||a.project==="all");
  $("#agentGrid").innerHTML=visible.map((a,i)=>`<article class="agent-card" style="--agent-color:${["#4ee1b2","#68a9ff","#ffbd5a"][i%3]}"><div class="agent-top"><span class="avatar">${a.icon}</span><i class="status-dot ${a.status==="waiting"?"waiting":a.status==="off"?"off":""}"></i></div><h3>${a.name}</h3><p>${a.role}</p><div class="agent-meta"><span>${projectName(a.project)}</span><span>${a.work}</span></div></article>`).join("");
  $("#activeAgents").textContent=visible.filter(a=>a.status==="active").length;
}

function renderOffice(){
  const projectMode=selected!=="all";
  const world=document.querySelector(".office-world");world.classList.toggle("project-office",projectMode);
  const sign=document.querySelector(".research-room .room-sign");
  sign.innerHTML=`<span></span>${projectMode?projectName(selected).toUpperCase()+" · İŞ OTAĞI":"ARAŞDIRMA VƏ ELAN"}`;
  const visible=agents.filter(a=>a.name!=="Baş koordinator"&&(selected==="all"?(a.project!=="all"):a.project===selected));
  const deskSpots=[{x:15,y:28},{x:31,y:28},{x:47,y:28},{x:63,y:28},{x:79,y:28},{x:87,y:43}];
  const corridorSpots=[{x:28,y:70},{x:40,y:70},{x:52,y:70},{x:64,y:70},{x:76,y:70}];
  let deskIndex=0,corridorIndex=0;
  $("#officePeople").innerHTML=visible.map((a,i)=>{let p;if(projectMode){p=a.status==="active"?(deskSpots[deskIndex++]||deskSpots[5]):(corridorSpots[corridorIndex++]||{x:50,y:70})}else p=officePositions[a.name]||{x:12+i*9,y:48};const entering=a.justAssigned?"entering":"";delete a.justAssigned;return `<button class="office-person ${!projectMode&&p.move?"walking":""} ${entering} ${a.status}" style="--x:${p.x}%;--y:${p.y}%;--delay:${i*.55}s" data-agent-name="${a.name}"><span class="work-bubble">${a.status==="active"?"masada işləyir":a.status==="waiting"?"dəhlizdə gözləyir":"fasilə"}</span><span class="mini-head">${["👩🏻‍💻","👨🏻‍💻","🧑🏻‍💼","👩🏻‍🎨","👨🏻‍🔧"][i%5]}</span><span class="mini-body"></span><b>${a.name}</b><i class="mini-status"></i></button>`}).join("");
  document.querySelectorAll("[data-agent-name]").forEach(el=>el.onclick=()=>showAgent(el.dataset.agentName));
  renderProjectOps(visible);
}

function renderProjectOps(visible){const waiting=visible.filter(a=>a.status!=="active").length,working=visible.filter(a=>a.status==="active").length;$("#projectOps").innerHTML=selected==="all"?`<div><span>⌂</span><b>Ümumi ofis görünüşü</b><small>Layihə seçəndə onun ayrıca otağı açılır</small></div>`:`<div><span>▦</span><b>${projectName(selected)} ofisi</b><small>${working} masada işləyir · ${waiting} dəhlizdə gözləyir</small></div><div class="assistant-station"><span>✦</span><b>Aylin layihəni izləyir</b><small>Agentləri çağırır və report toplayır</small></div>`}
function showAgent(name){const a=agents.find(x=>x.name===name);if(!a)return;$("#agentDetail").innerHTML=`<div><span class="detail-avatar">${a.icon}</span><div><small>${projectName(a.project).toUpperCase()}</small><b>${a.name}</b><p>${a.role} · ${a.work}</p></div></div><div class="agent-actions">${a.result?`<button class="result" data-agent-action="result" data-name="${a.name}">Nəticəyə bax</button>`:""}<button class="command" data-agent-action="task" data-name="${a.name}">Komanda ver</button><button data-agent-action="rename" data-name="${a.name}">Adını dəyiş</button><button data-agent-action="call" data-name="${a.name}">Kabinetə çağır</button><button class="danger" data-agent-action="remove" data-name="${a.name}">İşdən çıxar</button></div>`;}

function fillAgentSelects(){const options=agents.map(a=>`<option value="${a.name}">${a.name} · ${projectName(a.project)}</option>`).join("");$("#callAgent").innerHTML=options;$("#agentProject").innerHTML=projects.filter(p=>p.id!=="all").map(p=>`<option value="${p.id}">${p.name}</option>`).join("");}
function callAgent(name){const el=[...document.querySelectorAll("[data-agent-name]")].find(x=>x.dataset.agentName===name);if(!el)return toast("Agent hazırda bu ofisdə deyil");el.classList.add("called");showAgent(name);toast(`Aylin ${name} agentini kabinetə çağırdı`);setTimeout(()=>el.classList.remove("called"),9000)}
function renderErrors(){$("#errorCount").textContent=`${errorReports.length} açıq xəta`;$("#errorReportList").innerHTML=errorReports.map(r=>`<article class="error-report"><header><b>${r.agent} · ${r.title}</b><time>${r.time}</time></header><p>${r.detail}</p><footer>${r.action}</footer></article>`).join("");}

function renderTasks(){
  const visible=tasks.filter(t=>selected==="all"||t.project===projectName(selected)||t.project==="Bütün layihələr");
  $("#taskList").innerHTML=visible.map(t=>`<article class="task"><div><b>${t.title}</b><p>${t.agent}</p></div><span class="tag">${t.project}</span><span class="task-status ${t.status}">${t.label}</span><div class="progress"><span style="width:${t.progress}%"></span></div></article>`).join("")||`<p style="color:var(--muted)">Bu layihədə tapşırıq yoxdur.</p>`;
  $("#queuedTasks").textContent=tasks.filter(t=>t.status!=="done").length;
  $("#doneTasks").textContent=tasks.filter(t=>t.status==="done").length+20;
}

function render(){
  renderNav();renderAgents();renderOffice();renderTasks();fillAgentSelects();renderErrors();
  const name=projectName(selected);
  $("#pageTitle").textContent=selected==="all"?"Ofis":name;
  $("#selectedProjectBadge").textContent=name;
  $("#officeProject").textContent=name;
}

function toast(message){const el=$("#toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2600)}

$("#activityFeed").innerHTML=activities.map((a,i)=>`<article class="activity"><i style="background:${i===0?"var(--green)":i===4?"var(--amber)":"var(--blue)"}"></i><div><b>${a[0]}</b><p>${a[1]}</p></div><time>${a[2]}</time></article>`).join("");
$("#taskProject").innerHTML=projects.filter(p=>p.id!=="all").map(p=>`<option value="${p.id}">${p.name}</option>`).join("");

document.querySelectorAll("[data-provider]").forEach(b=>b.onclick=()=>{provider=b.dataset.provider;document.querySelectorAll("[data-provider]").forEach(x=>x.classList.toggle("active",x===b));});
$("#newTask").onclick=()=>$("#taskDialog").showModal();
$("#addAgentButton").onclick=()=>{if(selected!=="all")$("#agentProject").value=selected;$("#agentDialog").showModal();};
$("#assistantCommandButton").onclick=()=>{$("#assistantReply").innerHTML='<span>✦</span><div><b>Aylin hazırdır</b><p>Agent və komandanı seçin. Nəticəni burada görəcəksiniz.</p></div>';$("#assistantDialog").showModal();};
$("#errorReportsButton").onclick=()=>$("#reportsDialog").showModal();
$("#saveAgent").onclick=e=>{const name=$("#agentName").value.trim(),role=$("#agentRole").value.trim();if(!name||!role){e.preventDefault();return}if(agents.some(a=>a.name.toLowerCase()===name.toLowerCase())){e.preventDefault();return toast("Bu adda agent artıq var")}agents.push({name,role,project:$("#agentProject").value,icon:"◆",status:"waiting",work:"Yeni işçi",provider:$("#agentProvider").value});saveAgents();render();$("#agentName").value="";$("#agentRole").value="";toast(`${name} komandaya əlavə edildi`)};
$("#sendAssistantCommand").onclick=()=>{const name=$("#callAgent").value,action=$("#assistantAction").value,note=$("#assistantNote").value.trim();let message="";if(action==="call"){callAgent(name);message=`${name} direktor kabinetinə çağırıldı.`}else if(action==="pause"){const a=agents.find(x=>x.name===name);a.status="off";a.work="Direktor tərəfindən dayandırılıb";saveAgents();render();message=`${name} agentinin işi dayandırıldı.`;toast(message)}else if(action==="resume"){const a=agents.find(x=>x.name===name);a.status="active";a.work="İşə qayıtdı";saveAgents();render();message=`${name} yenidən işə qaytarıldı.`;toast(message)}else{message=`${name} agentindən report istəndi.`;toast(message)}$("#assistantReply").innerHTML=`<span>✓</span><div><b>Komanda qəbul edildi</b><p>${message}${note?` Qeyd: ${note}`:""}</p></div>`;};
$("#agentDetail").onclick=e=>{const button=e.target.closest("[data-agent-action]");if(!button)return;const name=button.dataset.name,action=button.dataset.agentAction;if(action==="result")return showResult(agents.find(a=>a.name===name));if(action==="task"){const agent=agents.find(a=>a.name===name);$("#directAgentName").value=name;$("#agentTaskTitle").textContent=`${name} agentinə komanda`;$("#directAgentTask").value="";$("#directProvider").value=agent?.provider==="anthropic"?"claude":["openai","claude"].includes(agent?.provider)?agent.provider:"auto";return $("#agentTaskDialog").showModal()}if(action==="call")return callAgent(name);if(action==="rename"){const next=prompt("Agentin yeni adı:",name)?.trim();if(!next||next===name)return;agents.find(a=>a.name===name).name=next;saveAgents();render();toast("Agentin adı dəyişdirildi")}if(action==="remove"){if(!confirm(`${name} agentini işdən çıxarmaq istəyirsiniz?`))return;agents=agents.filter(a=>a.name!==name);saveAgents();render();$("#agentDetail").innerHTML='<div><span class="detail-avatar">✓</span><div><small>İŞDƏN ÇIXARILDI</small><b>Agent komandadan silindi</b></div></div>';toast(`${name} işdən çıxarıldı`)}};
$("#assignDirectTask").onclick=async e=>{e.preventDefault();const name=$("#directAgentName").value,text=$("#directAgentTask").value.trim(),chosenProvider=$("#directProvider").value;if(!text)return;const a=agents.find(x=>x.name===name),providerLabel=chosenProvider==="openai"?"OpenAI":chosenProvider==="claude"?"Claude":"Avtomatik AI";a.status="active";a.work=`${providerLabel} tapşırığı icra edir...`;a.justAssigned=true;const taskRecord={title:text,project:projectName(a.project),status:"running",label:`${providerLabel} işləyir`,progress:18,agent:name};tasks.unshift(taskRecord);saveAgents();render();showAgent(name);$("#agentTaskDialog").close();toast(`${name} masaya keçir və ${providerLabel} ilə işləyir`);try{const data=await runRealAgent(a,text,chosenProvider);a.status="waiting";a.work="Nəticə hazırdır";a.result=data.output;a.resultProvider=data.provider;a.resultModel=data.model;taskRecord.status="done";taskRecord.label="Tamamlandı";taskRecord.progress=100;saveAgents();render();showAgent(name);showResult(a)}catch(error){a.status="off";a.work=`Xəta: ${error.message}`;taskRecord.status="approval";taskRecord.label="API xətası";saveAgents();render();showAgent(name);toast(error.message)}};
$("#createTask").onclick=e=>{const text=$("#taskText").value.trim();if(!text){e.preventDefault();return}const p=$("#taskProject").value;tasks.unshift({title:text,project:projectName(p),status:"running",label:"Növbədə",progress:5,agent:"Baş koordinator"});renderTasks();$("#taskText").value="";toast("Tapşırıq növbəyə əlavə edildi")};
$("#sendCommand").onclick=async()=>{const text=$("#commandInput").value.trim();if(!text)return toast("Tapşırığı yazın");const coordinator={name:"Baş koordinator",role:"Tapşırıqları bölür və nəticələri birləşdirir",project:selected},providerLabel=provider==="openai"?"OpenAI":provider==="claude"?"Claude":"Avtomatik AI",taskRecord={title:text,project:projectName(selected),status:"running",label:`${providerLabel} işləyir`,progress:18,agent:"Baş koordinator"};tasks.unshift(taskRecord);$("#commandInput").value="";renderTasks();toast("Koordinator real AI tapşırığına başladı");try{const data=await runRealAgent(coordinator,text,provider);taskRecord.status="done";taskRecord.label="Tamamlandı";taskRecord.progress=100;coordinator.result=data.output;coordinator.resultProvider=data.provider;coordinator.resultModel=data.model;renderTasks();showResult(coordinator)}catch(error){taskRecord.status="approval";taskRecord.label="API xətası";renderTasks();toast(error.message)}};
$("#pauseAll").onclick=()=>toast("Agentləri dayandırmaq üçün server bağlantısı gözlənilir");
$("#settingsButton").onclick=()=>toast("Ayarlar modulu növbəti mərhələdə qoşulacaq");
$("#sidebarToggle").onclick=()=>setSidebar(true);
$("#sidebarClose").onclick=()=>setSidebar(false);
$("#clearCompleted").onclick=()=>{tasks=tasks.filter(t=>t.status!=="done");renderTasks();toast("Tamamlanan tapşırıqlar gizlədildi")};

fetch("/api/health").then(r=>r.json()).then(data=>{if(!data.ok)throw new Error();}).catch(()=>toast("Server bağlantısı yoxlanılır"));
setSidebar(localStorage.getItem("agent-office-sidebar")==="open");
render();
