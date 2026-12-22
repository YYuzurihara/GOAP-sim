// Offline inference on the JSON serialization of the exported ONNX graph.
// This adapter implements only the operators and single-row shapes in policy.onnx.
(() => {
  'use strict';
  const {keys,labels,observe,weights} = DeliveryObservation;
  const ops = {
    Gemm(x,w,b) {
      if (x.length*b.length!==w.length) throw Error('ONNX input shape mismatch');
      return b.map((bias,j)=>x.reduce((sum,v,i)=>sum+v*w[i*b.length+j],0)+bias);
    },
    Clip(x,[low],[high]) { return x.map(v=>Math.min(high,Math.max(low,v))); },
    Exp(x) { return x.map(Math.exp); },
    Cast(x) { return x.map(Math.fround); }
  };
  function infer(graph,constants,state) {
    const values = {...constants,[graph.input[0].name]:state};
    for (const node of graph.node) {
      values[node.output[0]] = ops[node.opType](...node.input.map(k=>values[k]));
    }
    return values[graph.output[0].name];
  }
  // Keep the exact observation, including the physical bridge state before
  // the planner builds its hypothetical search nodes. Drawing never runs inference.
  const traces = new WeakMap();
  function createModel(graph) {
    const constants = Object.fromEntries(graph.initializer.map(t => [t.name,t.doubleData]));
    return (game,reason) => {
      const input = observe(game);
      const output = weights(infer(graph,constants,input));
      if (!traces.has(game)) traces.set(game,[]);
      const trace = traces.get(game);
      trace.push({number:trace.length+1,time:game.time,reason,input,output});
      return output;
    };
  }
  const model=createModel(PolicyGraph), initial=createModel(InitialGraph);
  globalThis.DeliveryCosts = {keys,labels,base:[1,9,9,7,.95],model,initial,trace:game=>traces.get(game)};
})();
