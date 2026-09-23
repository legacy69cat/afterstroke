const $ = (id) => document.getElementById(id);
let model, sample, timer, frame = 0, selection = 0;
const links = [[0,1],[1,9],[9,2],[9,3],[3,4],[4,5],[9,6],[6,7],[7,8]];
async function request(path, body) {
  const response = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: body ? {"Content-Type":"application/json"} : {},
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error("Не удалось получить результат. Проверьте, что локальный сервер запущен.");
  return response.json();
}
function fail(error) { $("error").textContent = error.message; $("error").hidden = false; }
function stop() { clearInterval(timer); timer = null; $("play").textContent = "Воспроизвести"; }
function draw() {
  if (!sample) return;
  const canvas = $("pose"), ctx = canvas.getContext("2d");
  ctx.clearRect(0,0,800,560);
  const all = sample.frames.flat();
  const minX = Math.min(...all.map(p=>p[0])), maxX = Math.max(...all.map(p=>p[0]));
  const minY = Math.min(...all.map(p=>p[1])), maxY = Math.max(...all.map(p=>p[1]));
  const scale = Math.min(680/Math.max(maxX-minX,.1),440/Math.max(maxY-minY,.1));
  const xy = p => [400+(p[0]-(minX+maxX)/2)*scale,280-(p[1]-(minY+maxY)/2)*scale];
  const points = sample.frames[frame].map(xy);
  ctx.strokeStyle="#1f6f64"; ctx.fillStyle="#17201c"; ctx.lineWidth=6; ctx.lineCap="round";
  for (const [a,b] of links) { ctx.beginPath(); ctx.moveTo(...points[a]); ctx.lineTo(...points[b]); ctx.stroke(); }
  for (const p of points) { ctx.beginPath(); ctx.arc(...p,6,0,Math.PI*2); ctx.fill(); }
  $("frame").value=frame; $("frame-number").textContent=`${frame+1} / 64`;
}
async function choose() {
  const current = ++selection;
  stop(); sample=null; $("pose").getContext("2d").clearRect(0,0,800,560);
  $("predict").disabled=true; $("play").disabled=true; $("frame").disabled=true;
  $("scores").replaceChildren(); $("timing").textContent=""; $("truth").textContent="";
  $("prediction").textContent="Выберите запись, затем запустите предсказание.";
  if (!$("sample").value) { $("prediction").textContent="Нет записей для этого фильтра."; return; }
  try {
    const next = await request("/api/sample/"+$("sample").value);
    if (current !== selection) return;
    sample=next; frame=0; draw();
    $("truth").textContent=`Метка набора: ${sample.label}. Участник ${sample.subject}, test.`;
    $("predict").disabled=false; $("play").disabled=false; $("frame").disabled=false;
  } catch(error) { if (current === selection) fail(error); }
}
function filter() {
  const exercise=$("exercise").value, mode=$("filter").value;
  $("sample").replaceChildren();
  for (const item of model.samples) {
    if (exercise!=="all" && item.label!==Number(exercise)) continue;
    if (mode==="errors" && item.top_correct) continue;
    if (mode==="abstain" && item.status!=="inconclusive") continue;
    $("sample").add(new Option(`№ ${item.id+1} · участник ${item.subject} · ${model.labels[item.label]}`,item.id));
  }
  choose();
}
$("exercise").onchange=filter; $("filter").onchange=filter; $("sample").onchange=choose;
$("play").onclick=()=> {
  if (timer) return stop();
  if (!sample) return;
  $("play").textContent="Пауза";
  timer=setInterval(()=>{frame=(frame+1)%64;draw();},80);
};
$("frame").oninput=()=>{stop();frame=Number($("frame").value);draw();};
document.addEventListener("visibilitychange",()=>{if(document.hidden)stop();});
$("predict").onclick=async()=>{
  const current=selection, id=sample.id;
  $("predict").disabled=true; $("error").hidden=true;
  $("prediction").textContent="Выполняем предсказание сохранёнными весами…";
  try {
    const result=await request("/api/predict",{id});
    if(current!==selection)return;
    $("prediction").textContent=result.prediction
      ? `Распознано: ${result.prediction}`
      : `Модель воздержалась от ответа. Верхний класс: ${result.top_label}.`;
    $("timing").textContent=`Новый расчёт на CPU: ${result.elapsed_ms} мс · ${result.model_version}`;
    $("scores").replaceChildren();
    result.scores.map((value,index)=>({value,index})).sort((a,b)=>b.value-a.value).forEach(({value,index})=>{
      const li=document.createElement("li"), name=document.createElement("span"), number=document.createElement("span"), bar=document.createElement("progress");
      name.textContent=model.labels[index]; number.textContent=value.toFixed(3);
      bar.max=1;bar.value=value;bar.setAttribute("aria-label",model.labels[index]);
      li.append(name,number,bar);$("scores").append(li);
    });
  } catch(error) { if(current===selection)fail(error); }
  finally { if(current===selection)$("predict").disabled=false; }
};
(async()=>{
  try {
    model=await request("/api/model");
    model.labels.forEach((label,index)=>$("exercise").add(new Option(label,index)));
    const metrics=[
      ["Точность на test",(model.test.accuracy*100).toFixed(2)+"%"],
      ["Macro-F1",model.test.macro_f1.toFixed(4)],
      ["Записи / люди в test",model.counts.test.samples+" / "+model.counts.test.subjects],
      ["Подгруппа пациентов",(model.patient_test.accuracy*100).toFixed(1)+"%"],
      ["Параметров",model.parameters.toLocaleString("ru-RU")],
    ];
    metrics.forEach(([label,value])=>{const div=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");dt.textContent=label;dd.textContent=value;div.append(dt,dd);$("metrics").append(div);});
    $("verification").textContent=`При запуске повторно проверены все ${model.samples.length} записей. Метрики включают все ответы, в том числе ${model.abstentions} случаев ниже порога 0,7. Подгруппа пациентов: ${model.patient_samples} записей.`;
    $("checksum").textContent="SHA-256 весов: "+model.weights_sha256;
    $("loading").hidden=true; $("workspace").hidden=false; filter();
  } catch(error) { $("loading").hidden=true;fail(error); }
})();
