export function energy(capacity,start,target){
 if(![capacity,start,target].every(Number.isFinite)||capacity<1||capacity>500||start<0||target>100||target<=start)return null;
 return capacity*(target-start)/100;
}
export function compare(amount,a,b){
 if(![amount,a,b].every(Number.isFinite)||amount<.01||amount>500||Math.min(a,b)<0||Math.max(a,b)>1000000)return null;
 return {first:amount*a,second:amount*b,difference:amount*Math.abs(a-b)};
}
