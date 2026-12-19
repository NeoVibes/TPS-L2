// The filename lives only in this page's controls. Sound choice is independent of mute.
export function createLocalTape({$, state, audio, transport, views}) {
  const input = $("localFile"), stage = $("stage"), status = $("localStatus");
  let ticket = 0, timer;
  const message = (text, delay = 0) => {
    clearTimeout(timer);
    status.textContent = text;
    status.hidden = false;
    if (delay) timer = setTimeout(()=>status.hidden=true,delay);
  };
  async function choose(file) {
    if (!file || state.graphicsUnavailable || state.benchActive) return;
    const id = ++ticket;
    message("Checking audio…");
    try {
      if (!await audio.loadLocal(file) || id !== ticket) return;
      const name = file.name.length > 33 ? file.name.slice(0,21) + "…" + file.name.slice(-10) : file.name;
      const menu = $("audioSource");
      const option = menu.querySelector('[value="local"]') || new Option("", "local");
      option.textContent = "Local tape";
      if (!option.parentElement) menu.add(option);
      $("localName").textContent = name;
      $("localName").hidden = false;
      transport.operation({type:"audio-source", value:"local"});
      views.sync();
      message("Loaded " + name, 4000);
    } catch {
      if (id === ticket) message("This browser could not play that file. Try another audio file.",7000);
    }
  }
  $("loadTape").onclick = () => input.click();
  input.onchange = () => { const file = input.files[0]; input.value = ""; choose(file); };
  for (const type of ["dragover","drop"]) stage.addEventListener(type,event=>{
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    if (type === "drop") choose(event.dataTransfer.files[0]);
  },true);
  window.addEventListener("pagehide",event=>{
    if (!event.persisted) { ticket++; clearTimeout(timer); audio.dispose(); }
  });
}
