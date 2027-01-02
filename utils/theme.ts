/** Nút sáng/tối phát sự kiện này, đoạn script bên dưới lắng nghe và đổi nền. */
export const TOGGLE_THEME_EVENT = "ithus:toggle-theme";

const STORAGE_KEY = "ithus-theme";

/**
 * Chạy ngay trong <head>, trước khi trang được vẽ, nên không bị loé sai màu.
 *
 * - Bình thường trang theo cài đặt sáng/tối của máy, máy đổi thì trang đổi theo.
 * - Bấm nút để chọn khác với máy thì nhớ lựa chọn đó.
 * - Bấm về đúng nền của máy thì quên lựa chọn, trang lại theo máy.
 */
export const THEME_SCRIPT = `(function(){
var root=document.documentElement,key="${STORAGE_KEY}",chosen=null;
var system=matchMedia("(prefers-color-scheme: dark)");
var bar=document.createElement("meta");bar.name="theme-color";document.head.appendChild(bar);
try{chosen=localStorage.getItem(key)}catch(e){}
function machine(){return system.matches?"dark":"light"}
function apply(){
var theme=chosen==="dark"||chosen==="light"?chosen:machine();
root.dataset.theme=theme;
bar.content=theme==="dark"?"#071033":"#003C43";
}
system.addEventListener("change",apply);
addEventListener("storage",function(e){if(e.key===key){chosen=e.newValue;apply()}});
addEventListener("${TOGGLE_THEME_EVENT}",function(){
var next=root.dataset.theme==="dark"?"light":"dark";
chosen=next===machine()?null:next;
try{chosen?localStorage.setItem(key,chosen):localStorage.removeItem(key)}catch(e){}
apply();
});
apply();
})()`;
