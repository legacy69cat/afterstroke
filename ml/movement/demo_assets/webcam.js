import { FilesetResolver, PoseLandmarker } from "/vision.mjs";

const $ = id => document.getElementById(id);
const required = [11,13,15,12,14,16,23,24];
let stream, detector, loopId, generation=0, lastTime=-1, lastDetect=0;
let recording=false, preparing=false, busy=false, startAt=0, countdown, frames=[], timestamps=[];
const video=$("camera");

function clearCapture(message="Попытка очищена.") {
  clearInterval(countdown); preparing=false;recording=false;
  frames=[];timestamps=[];
  $("recognize").disabled=true;$("cancel").disabled=true;
  $("record").disabled=!stream || busy;
  $("capture-status").textContent=message;
}
function shutdown() {
  generation++; cancelAnimationFrame(loopId); clearCapture("Камера выключена.");
  stream?.getTracks().forEach(track=>track.stop()); stream=null;
  video.srcObject=null; detector?.close(); detector=null;
  $("enable").disabled=false;$("disable").disabled=true;$("record").disabled=true;
  $("camera-status").textContent="Камера выключена.";
}
function error(message) { $("error").textContent=message;$("error").hidden=false; }
async function enable() {
  $("error").hidden=true;$("enable").disabled=true;
  $("camera-status").textContent="Подключаем камеру и локальную модель позы…";
  const attempt=++generation;
  let opened, created;
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("UNSUPPORTED");
    const status=await fetch("/api/webcam/status").then(r=>r.json());
    if (!status.available) throw new Error("MODEL_UNAVAILABLE");
    opened=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:960},height:{ideal:720}},audio:false});
    if(attempt!==generation){opened.getTracks().forEach(t=>t.stop());return;}
    const vision=await FilesetResolver.forVisionTasks("/wasm");
    created=await PoseLandmarker.createFromOptions(vision,{
      baseOptions:{modelAssetPath:"/pose.task"},runningMode:"VIDEO",numPoses:1,
      minPoseDetectionConfidence:.5,minPosePresenceConfidence:.5,minTrackingConfidence:.5,
    });
    if(attempt!==generation){opened.getTracks().forEach(t=>t.stop());created.close();return;}
    stream=opened;detector=created;video.srcObject=stream;await video.play();
    if(attempt!==generation)return;
    stream.getVideoTracks()[0].onended=()=>shutdown();
    $("disable").disabled=false;$("record").disabled=busy;
    $("capture-status").textContent="Готово. Запишите один повтор.";
    lastTime=-1;lastDetect=0;loopId=requestAnimationFrame(loop);
  } catch(caught) {
    opened?.getTracks().forEach(t=>t.stop());created?.close();
    if(attempt!==generation)return;
    stream=null;detector=null;video.srcObject=null;$("enable").disabled=false;
    $("camera-status").textContent="Камера не подключена.";
    error(caught.name==="NotAllowedError" ? "Разрешите доступ к камере в настройках браузера." :
      caught.name==="NotFoundError" ? "Камера не найдена." :
      caught.message==="MODEL_UNAVAILABLE" ? "Сначала обучите локальную модель переноса. Команда указана в инструкции." :
      "Не удалось подключить камеру или модель позы. Проверьте разрешения и локальные файлы.");
  }
}
function loop(now) {
  if(!stream || !detector)return;
  if(video.readyState>=2 && video.currentTime!==lastTime && now-lastDetect>=100){
    lastTime=video.currentTime;lastDetect=now;
    try {
      const result=detector.detectForVideo(video,now);
      const image=result.landmarks[0], world=result.worldLandmarks[0];
      const visible=image?.length===33 && world?.length===33 &&
        required.every(i=>Number.isFinite(image[i].visibility) && image[i].visibility>=.6);
      $("camera-status").textContent=visible ? "Плечи, руки и таз видны." : "Расположитесь так, чтобы были видны руки и таз.";
      if(recording && visible){
        frames.push(world.map((p,i)=>[p.x,p.y,p.z,image[i].visibility]));
        timestamps.push(Math.round(now-startAt));
      }
      if(recording){
        $("capture-status").textContent=`Запись движения: ${((now-startAt)/1000).toFixed(1)} с · ${frames.length} кадров`;
        $("recognize").disabled=frames.length<13 || now-startAt<1500;
        if(now-startAt>=20000 || frames.length>=200)void recognize();
      }
    }catch{
      shutdown();error("Распознавание позы остановилось. Переподключите камеру.");
      return;
    }
  }
  loopId=requestAnimationFrame(loop);
}
function record() {
  if(!stream || busy || recording || preparing)return;
  clearCapture();$("prediction").textContent="";$("scores").replaceChildren();
  $("error").hidden=true;preparing=true;$("record").disabled=true;$("cancel").disabled=false;
  let seconds=3;$("capture-status").textContent=`Приготовьтесь: ${seconds}`;
  countdown=setInterval(()=>{
    seconds--;
    if(seconds>0){$("capture-status").textContent=`Приготовьтесь: ${seconds}`;return;}
    clearInterval(countdown);preparing=false;recording=true;startAt=performance.now();
    $("capture-status").textContent="Выполните один повтор и вернитесь в исходное положение.";
  },1000);
}
async function recognize() {
  if(!recording || busy)return;
  recording=false;busy=true;$("recognize").disabled=true;$("record").disabled=true;
  const attempt=generation;
  const payload={schema:"mediapipe-world-33x4-v1",segmented_repetition:true,frames,timestamps_ms:timestamps};
  frames=[];timestamps=[];$("cancel").disabled=true;
  $("capture-status").textContent="Модель вычисляет результат на этом компьютере…";
  try{
    const response=await fetch("/api/webcam/predict",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify(payload),signal:AbortSignal.timeout(15000),
    });
    if(!response.ok)throw new Error("request");
    const result=await response.json();
    if(attempt!==generation)return;
    $("prediction").textContent=result.prediction ? `Предположение модели: ${result.prediction}` : "Уверенного ответа нет.";
    $("capture-status").textContent=result.message || "Модель пока недоступна.";
    $("scores").replaceChildren();
    if(result.scores)result.scores.map((value,index)=>({value,index})).sort((a,b)=>b.value-a.value).forEach(({value,index})=>{
      const row=document.createElement("li"), label=document.createElement("span"), score=document.createElement("span");
      label.textContent=result.labels[index];score.textContent=value.toFixed(3);row.append(label,score);$("scores").append(row);
    });
  }catch{if(attempt===generation)error("Не удалось получить ответ локальной модели. Повторите попытку.");}
  finally{busy=false;$("record").disabled=!stream;}
}
$("enable").onclick=enable;$("disable").onclick=shutdown;
$("record").onclick=record;$("recognize").onclick=recognize;
$("cancel").onclick=()=>clearCapture();
window.addEventListener("pagehide",shutdown);
document.addEventListener("visibilitychange",()=>{if(document.hidden)shutdown();});
