// Import only in the merchant's backend. DISPATCH_URL and SECRET must match the Dispatch deployment.
async function dispatch(action,body){
  const r=await fetch(process.env.DISPATCH_URL+'/api/'+action,{method:'POST',headers:{Authorization:'Bearer '+process.env.SECRET,'Content-Type':'application/json'},body:JSON.stringify(body)})
  const x=await r.json();if(!r.ok)throw Error(x.error);return x
}
export async function prepareCheckout(id,itemsNaira){
  const q=await dispatch('lookup',{id})
  if(q.state!=='quoted'||q.expires<=Date.now())throw Error('Refresh delivery price')
  return {quoteId:q.id,deliveryNaira:q.amount,pin:q.dest,totalKobo:(itemsNaira+q.amount)*100,expires:q.expires}
}
// Call after verifying the payment with your provider. A payment landing after quote expiry needs manual handling.
export async function verifiedPayment(order,payment){
  if(!payment.paid||payment.currency!=='NGN'||payment.amountKobo!==order.totalKobo||payment.reference!==order.reference)throw Error('Payment mismatch')
  const t=await dispatch('accept',{id:order.quoteId,amount:order.deliveryNaira,order:order.reference,name:order.name,phone:order.phone,note:order.note})
  return {privateRiderLink:process.env.DISPATCH_URL+'/#rider='+t.rider,customerLink:process.env.DISPATCH_URL+'/#track='+t.viewer}
}
export const revoke=id=>dispatch('close',{id})
