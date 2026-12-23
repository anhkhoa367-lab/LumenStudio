(() => {
"use strict";
const MAX_FILES=10,MAX_FILE_BYTES=10*1024*1024,MAX_TOTAL_BYTES=25*1024*1024;
const ALLOWED_TYPES=new Set(["image/jpeg","image/png","image/webp"]);
const MODE_NAMES={general:"Tổng quan",ocr:"Đọc chữ (OCR)",objects:"Vật thể & chi tiết",compare:"So sánh ảnh"};
const $=id=>document.getElementById(id);
const state={files:[],mode:"general",result:"",resultMeta:null,controller:null,backendReady:false,toastTimer:null};
const el={
fileInput:$("fileInput"),dropzone:$("dropzone"),browseButton:$("browseButton"),previewGrid:$("previewGrid"),previewToolbar:$("previewToolbar"),
imageCounter:$("imageCounter"),selectedCount:$("selectedCount"),totalSize:$("totalSize"),clearButton:$("clearButton"),
summaryCount:$("summaryCount"),summaryMode:$("summaryMode"),summaryServer:$("summaryServer"),analyzeButton:$("analyzeButton"),
analyzeButtonText:$("analyzeButtonText"),cancelButton:$("cancelButton"),customQuestion:$("customQuestion"),charCount:$("charCount"),
resultsPanel:$("resultsPanel"),resultsMeta:$("resultsMeta"),resultBody:$("resultBody"),resultState:$("resultState"),
resultStateText:$("resultStateText"),connectionPill:$("connectionPill"),connectionText:$("connectionText"),
statusBanner:$("statusBanner"),bannerTitle:$("bannerTitle"),bannerMessage:$("bannerMessage"),guideButton:$("guideButton"),
previewModal:$("previewModal"),previewImage:$("previewImage"),previewFilename:$("previewFilename"),closePreview:$("closePreview")
};
function apiBaseUrl(){const raw=window.ANH_TAM_CONFIG&&window.ANH_TAM_CONFIG.apiBaseUrl;return typeof raw==="string"?raw.trim().replace(/\/+$/,""):""}
function formatBytes(bytes){return bytes<1024*1024?Math.max(1,Math.round(bytes/1024))+" KB":(bytes/1024/1024).toFixed(2)+" MB"}
function showToast(message){const toast=$("toast");toast.textContent=message;toast.classList.add("show");clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>toast.classList.remove("show"),2600)}
function setConnection(ready,message,detail){
state.backendReady=ready;el.connectionPill.classList.toggle("online",ready);el.connectionPill.classList.toggle("offline",!ready&&Boolean(apiBaseUrl()));
el.connectionText.textContent=message;el.bannerTitle.textContent=ready?"Máy chủ AI đã kết nối":"Giao diện đã sẵn sàng, máy chủ AI chưa kết nối";
el.bannerMessage.textContent=detail;el.statusBanner.classList.toggle("connected",ready);el.summaryServer.textContent=ready?"Đã kết nối":"Chưa kết nối";
el.summaryServer.style.color=ready?"var(--good)":"var(--warn)";updateAnalyzeButton();
}
async function checkBackend(){
const base=apiBaseUrl();
if(!base){setConnection(false,"Chưa kết nối AI","Trang đã được đưa lên GitHub Pages. Để phân tích AI thật, cần triển khai Worker ở máy chủ riêng và thêm URL vào config.js.");return}
try{
const response=await fetch(base+"/api/health",{method:"GET",headers:{"Accept":"application/json"},signal:AbortSignal.timeout(8000)});
const data=await response.json().catch(()=>({}));
if(!response.ok||data.configured!==true||data.rateLimitConfigured!==true)throw new Error(data.error||"Máy chủ chưa cấu hình khóa AI hoặc bộ giới hạn lượt gọi.");
setConnection(true,"AI ONLINE","Đã kết nối tới máy chủ phân tích. Tệp ảnh chỉ được gửi khi bạn nhấn nút phân tích.");
}catch(error){setConnection(false,"Không kết nối được","Không thể xác nhận máy chủ AI. Kiểm tra URL Worker, trạng thái triển khai và cấu hình CORS. "+(error&&error.message?error.message:""))}
}
function updateSummary(){
const count=state.files.length,total=state.files.reduce((sum,item)=>sum+item.file.size,0);
el.imageCounter.textContent=count+" / "+MAX_FILES+" ẢNH";el.selectedCount.textContent=count+" ảnh";el.totalSize.textContent=formatBytes(total);
el.summaryCount.textContent=count+" ảnh";el.summaryMode.textContent=MODE_NAMES[state.mode];el.previewToolbar.hidden=count===0;updateAnalyzeButton();
}
function updateAnalyzeButton(){const ready=state.files.length>0&&state.backendReady&&!state.controller;el.analyzeButton.disabled=!ready;if(!state.controller)el.analyzeButtonText.textContent=state.backendReady?"PHÂN TÍCH ẢNH":"CHỜ KẾT NỐI AI"}
function makePreviewCard(item,index){
const card=document.createElement("article");card.className="preview-card";
const previewButton=document.createElement("button");previewButton.type="button";previewButton.className="preview-image-button";previewButton.setAttribute("aria-label","Xem ảnh "+item.file.name);
const image=document.createElement("img");image.src=item.url;image.alt=item.file.name;image.loading="lazy";previewButton.append(image);previewButton.addEventListener("click",()=>openPreview(item));
const info=document.createElement("div");info.className="preview-card-info";
const number=document.createElement("span");number.className="preview-index";number.textContent=String(index+1).padStart(2,"0");
const labels=document.createElement("div");labels.style.minWidth="0";const name=document.createElement("span");name.className="preview-filename";name.textContent=item.file.name;name.title=item.file.name;
const size=document.createElement("span");size.className="preview-size";size.textContent=formatBytes(item.file.size);labels.append(name,size);info.append(number,labels);
const remove=document.createElement("button");remove.type="button";remove.className="remove-image";remove.textContent="×";remove.setAttribute("aria-label","Xóa "+item.file.name);remove.addEventListener("click",()=>removeFile(item.id));
card.append(previewButton,info,remove);return card;
}
function renderPreviews(){el.previewGrid.replaceChildren();state.files.forEach((item,index)=>el.previewGrid.append(makePreviewCard(item,index)));updateSummary()}
function addFiles(fileList){
if(state.controller){showToast("Đang phân tích. Hãy chờ hoặc hủy trước khi thay đổi ảnh.");return}
const incoming=Array.from(fileList||[]);if(!incoming.length)return;let added=0;const rejected=[];
for(const file of incoming){
if(!ALLOWED_TYPES.has(file.type)){rejected.push(file.name+": chỉ hỗ trợ JPG, PNG hoặc WEBP");continue}
if(file.size<=0){rejected.push(file.name+": tệp rỗng");continue}
if(file.size>MAX_FILE_BYTES){rejected.push(file.name+": vượt quá 10 MB");continue}
if(state.files.length>=MAX_FILES){rejected.push(file.name+": đã đạt giới hạn 10 ảnh");continue}
const existing=state.files.some(item=>item.file.name===file.name&&item.file.size===file.size&&item.file.lastModified===file.lastModified);
if(existing){rejected.push(file.name+": ảnh đã được thêm");continue}
const currentTotal=state.files.reduce((sum,item)=>sum+item.file.size,0);
if(currentTotal+file.size>MAX_TOTAL_BYTES){rejected.push(file.name+": tổng dung lượng sẽ vượt 25 MB");continue}
state.files.push({id:window.crypto&&crypto.randomUUID?crypto.randomUUID():String(Date.now())+"-"+Math.random().toString(16).slice(2),file,url:URL.createObjectURL(file)});added++;
}
renderPreviews();if(added)showToast("Đã thêm "+added+" ảnh.");
if(rejected.length)showToast(rejected.slice(0,2).join(" · ")+(rejected.length>2?" · +"+(rejected.length-2)+" tệp khác":""));
el.fileInput.value="";
}
function removeFile(id){
if(state.controller)return;
const index=state.files.findIndex(item=>item.id===id);if(index<0)return;URL.revokeObjectURL(state.files[index].url);state.files.splice(index,1);renderPreviews();
if(!state.files.length&&!state.controller){el.resultsPanel.hidden=true;state.result="";state.resultMeta=null}
}
function clearFiles(){
if(state.controller)return;state.files.forEach(item=>URL.revokeObjectURL(item.url));state.files=[];renderPreviews();
el.resultsPanel.hidden=true;state.result="";state.resultMeta=null;showToast("Đã xóa toàn bộ ảnh.");
}
function openPreview(item){el.previewImage.src=item.url;el.previewImage.alt=item.file.name;el.previewFilename.textContent=item.file.name;el.previewModal.hidden=false;el.closePreview.focus()}
function closePreview(){el.previewModal.hidden=true;el.previewImage.removeAttribute("src")}
function selectMode(mode){
if(state.controller)return;
if(!Object.prototype.hasOwnProperty.call(MODE_NAMES,mode))return;state.mode=mode;
document.querySelectorAll(".mode-card").forEach(button=>{const active=button.dataset.mode===mode;button.classList.toggle("active",active);button.setAttribute("aria-pressed",String(active))});updateSummary();
}
function setBusy(busy,message){
if(busy){el.resultState.hidden=false;el.resultStateText.textContent=message||"Đang phân tích từng ảnh…";el.analyzeButton.disabled=true;el.analyzeButtonText.textContent="ĐANG PHÂN TÍCH…";el.cancelButton.hidden=false;document.querySelectorAll(".mode-card").forEach(button=>button.disabled=true);document.querySelectorAll(".remove-image").forEach(button=>button.disabled=true);el.clearButton.disabled=true}
else{el.resultState.hidden=true;el.cancelButton.hidden=true;state.controller=null;document.querySelectorAll(".mode-card").forEach(button=>button.disabled=false);document.querySelectorAll(".remove-image").forEach(button=>button.disabled=false);el.clearButton.disabled=false;updateAnalyzeButton()}
}
function displayError(message){
el.resultsPanel.hidden=false;el.resultsMeta.textContent="Phân tích chưa hoàn tất";
el.resultBody.textContent="Không thể phân tích ảnh.\n\n"+message+"\n\nHãy kiểm tra kết nối máy chủ và thử lại. Nếu lỗi tiếp tục, hãy xem README trong repository.";
el.resultsPanel.scrollIntoView({behavior:"smooth",block:"start"});
}
async function analyzeImages(){
if(!state.files.length){showToast("Hãy chọn ít nhất một ảnh.");return}
if(!state.backendReady||!apiBaseUrl()){showToast("Máy chủ AI chưa được kết nối.");$("setupGuide").scrollIntoView({behavior:"smooth",block:"start"});return}
const runFiles=state.files.slice(),runMode=state.mode,runDetail=$("detailSelect").value;
const formData=new FormData();runFiles.forEach(item=>formData.append("images",item.file,item.file.name));
formData.append("mode",runMode);formData.append("detail",runDetail);formData.append("question",el.customQuestion.value.trim());
state.controller=new AbortController();setBusy(true,"Đang gửi "+state.files.length+" ảnh đến AI. Ảnh sẽ được phân tích riêng theo đúng tên tệp…");
el.resultsPanel.hidden=false;el.resultsMeta.textContent=runFiles.length+" ảnh · "+MODE_NAMES[runMode]+" · Đang xử lý";
el.resultBody.textContent="AI đang kiểm tra hình ảnh và đối chiếu nội dung. Không đóng trang trong khi yêu cầu đang chạy.";
el.resultsPanel.scrollIntoView({behavior:"smooth",block:"start"});
try{
const response=await fetch(apiBaseUrl()+"/api/analyze",{method:"POST",body:formData,signal:state.controller.signal});
const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"Máy chủ trả về lỗi HTTP "+response.status+".");
if(typeof data.result!=="string"||!data.result.trim())throw new Error("Máy chủ không trả về nội dung phân tích.");
state.result=data.result.trim();state.resultMeta={date:new Date().toISOString(),model:data.model||"Không rõ",imageCount:data.imageCount||runFiles.length,mode:MODE_NAMES[runMode],files:runFiles.map(item=>item.file.name)};
el.resultBody.textContent=state.result;el.resultsMeta.textContent="Hoàn tất · "+state.resultMeta.imageCount+" ảnh · "+state.resultMeta.mode+" · "+state.resultMeta.model;
showToast("Phân tích hoàn tất. Hãy đối chiếu thông tin quan trọng với ảnh gốc.");
}catch(error){
if(error&&error.name==="AbortError")displayError("Bạn đã hủy yêu cầu phân tích.");
else{displayError(error&&error.message?error.message:"Lỗi kết nối không xác định.");showToast("Phân tích không thành công.")}
state.result="";state.resultMeta=null;
}finally{setBusy(false)}
}
async function copyResult(){if(!state.result)return showToast("Chưa có kết quả để sao chép.");try{await navigator.clipboard.writeText(state.result);showToast("Đã sao chép kết quả.")}catch{showToast("Trình duyệt không cho phép sao chép tự động.")}}
function downloadFile(filename,content,mime){
const blob=new Blob([content],{type:mime}),url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function downloadMarkdown(){
if(!state.result)return showToast("Chưa có kết quả để tải.");
const header="# Kết quả phân tích ảnh\n\n- Thời gian: "+new Date(state.resultMeta.date).toLocaleString("vi-VN")+"\n- Chế độ: "+state.resultMeta.mode+"\n- Mô hình: "+state.resultMeta.model+"\n- Tệp: "+state.resultMeta.files.join(", ")+"\n\n---\n\n";
downloadFile("anh-tam-ai-ket-qua.md",header+state.result+"\n","text/markdown;charset=utf-8");
}
function downloadJson(){
if(!state.result||!state.resultMeta)return showToast("Chưa có kết quả để tải.");
downloadFile("anh-tam-ai-ket-qua.json",JSON.stringify({product:"Anh Tam AI",metadata:state.resultMeta,result:state.result},null,2),"application/json;charset=utf-8");
}
el.browseButton.addEventListener("click",event=>{event.stopPropagation();el.fileInput.click()});
el.dropzone.addEventListener("click",event=>{if(event.target.closest("button"))return;el.fileInput.click()});
el.dropzone.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();el.fileInput.click()}});
el.fileInput.addEventListener("change",()=>addFiles(el.fileInput.files));
el.dropzone.addEventListener("dragover",event=>{event.preventDefault();el.dropzone.classList.add("drag-over")});
el.dropzone.addEventListener("dragleave",event=>{if(!el.dropzone.contains(event.relatedTarget))el.dropzone.classList.remove("drag-over")});
el.dropzone.addEventListener("drop",event=>{event.preventDefault();el.dropzone.classList.remove("drag-over");addFiles(event.dataTransfer.files)});
document.addEventListener("paste",event=>{
const files=Array.from(event.clipboardData&&event.clipboardData.items||[]).filter(item=>item.kind==="file").map(item=>item.getAsFile()).filter(Boolean);
if(files.length)addFiles(files);
});
el.clearButton.addEventListener("click",clearFiles);
document.querySelectorAll(".mode-card").forEach(button=>button.addEventListener("click",()=>selectMode(button.dataset.mode)));
el.customQuestion.addEventListener("input",()=>{el.charCount.textContent=el.customQuestion.value.length+" / 1000"});
el.analyzeButton.addEventListener("click",analyzeImages);
el.cancelButton.addEventListener("click",()=>{if(state.controller)state.controller.abort()});
$("copyButton").addEventListener("click",copyResult);$("downloadMarkdownButton").addEventListener("click",downloadMarkdown);$("downloadJsonButton").addEventListener("click",downloadJson);
el.guideButton.addEventListener("click",()=>$("setupGuide").scrollIntoView({behavior:"smooth",block:"start"}));
el.closePreview.addEventListener("click",closePreview);el.previewModal.addEventListener("click",event=>{if(event.target===el.previewModal)closePreview()});
document.addEventListener("keydown",event=>{if(event.key==="Escape")closePreview()});
window.addEventListener("beforeunload",()=>state.files.forEach(item=>URL.revokeObjectURL(item.url)));
updateSummary();checkBackend();
})();