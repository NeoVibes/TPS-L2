// Order expresses the basis for a dimension, independent of the comparison result.
export const colours = {
  measured:"#14866b", standard:"#278dbe", documented:"#9a68c0", reported:"#d67731",
  "photo-measured":"#cf5685", designed:"#c9a53d", unlinked:"#909ba1"
};

export function partEvidence(data,id,variant) {
  const entries = (data.links[id]?.[variant] || []).map(key=>{
    const t = data.targets[key];
    return {id:key, basis:t.basis, type:t.class, result:t.role || t.outcome[variant]};
  });
  const comparisons = entries.filter(t=>!["planned","source"].includes(t.result));
  const classes = Object.keys(colours).filter(key=>comparisons.some(t=>t.type === key));
  const fail = comparisons.some(t=>t.result === "fail");
  const mixed = classes.length > 1;
  const unverified = !comparisons.length || comparisons.some(t=>["no data","no check"].includes(t.result));
  const colour = colours[classes[0] || "unlinked"];
  const markers = [fail && "Failing", mixed && "Mixed"].filter(Boolean).join(" · ");
  const reason = classes.length ? classes.join(", ") :
    entries.length ? [entries.some(t=>t.result==="source") && "Model inputs",entries.some(t=>t.result==="planned") && "Pending work"].filter(Boolean).join(" and ") + " only" : "No linked dimensions";
  return {entries,classes,colour,markers,reason,all:true,mixed,unverified,fail};
}
