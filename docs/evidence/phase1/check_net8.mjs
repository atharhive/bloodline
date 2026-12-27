
const N=8;
const net=[[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7],[0,1],[2,3],[4,5],[6,7],[2,4],[3,5],[1,4],[3,6],[1,2],[3,4],[5,6]];
const check=(net)=>{let cases=1<<N;for(let c=0;c<cases;c++){let a=[];for(let i=0;i<N;i++)a.push((c>>i)&1);for(const [i,j] of net){if(a[i]>a[j])[a[i],a[j]]=[a[j],a[i]];}for(let i=0;i+1<N;i++)if(a[i]>a[i+1])return false;}return true;};
console.log("steps",net.length);
console.log("passes",check(net));
let allfail=true;for(let k=0;k<net.length;k++){const m=net.filter((_,i)=>i!==k);if(check(m)){allfail=false;console.log("still passes without step",k,m.length);}}
console.log("every single-step removal fails",allfail);
