import {energy,compare,mileageExample} from './cost.js';
const field=id=>document.getElementById(id);
const value=id=>field(id).valueAsNumber;
function calculate(){
 const kwh=energy(value('capacity'),value('start'),value('target'));
 const usable=kwh!==null&&kwh>=.01;
 field('apply').disabled=!usable;
 field('estimate').textContent=usable?mileageExample(kwh):'Check capacity and use a higher target with at least 0.01 kWh added.';
 const reference=field('comparisonRange');
 reference.textContent=mileageExample(value('amount'));
 reference.hidden=!reference.textContent||Number(kwh?.toFixed(4))===value('amount')&&usable;
 field('apply').textContent=usable?'Compare prices for '+Number(kwh.toFixed(4))+' kWh':'Use this estimate below';
 const result=compare(value('amount'),value('a'),value('b'));
 const format=new Intl.NumberFormat(undefined,{style:'currency',currency:field('currency').value}).format;
 field('cost').textContent=result?'A: '+format(result.first)+' · B: '+format(result.second)+' · Difference: '+format(result.difference):'Enter 0.01–500 kWh and two rates from 0 to 1,000,000.';
}
field('apply').onclick=()=>{
 const amount=energy(value('capacity'),value('start'),value('target'));
 if(amount!==null)field('amount').value=Number(amount.toFixed(4));
 calculate();
 field("amount").focus();
};
document.querySelector('.calc').oninput=calculate;
calculate();
