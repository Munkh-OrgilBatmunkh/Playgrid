// Botxon API key test: makes the same request as the Botxon documentation example.
// It creates one unpaid 1000 MNT test invoice. Nothing is charged unless someone pays it.
//
// Windows PowerShell:   $env:BOTXON_GATEWAY_KEY="gw_live_..." ; node test-botxon.mjs
// Mac / Linux:          BOTXON_GATEWAY_KEY=gw_live_... node test-botxon.mjs

const key = process.env.BOTXON_GATEWAY_KEY
if (!key) {
  console.log('BOTXON_GATEWAY_KEY is not set in this terminal.')
  process.exit(1)
}

// The header may only contain plain ASCII. Look-alike letters (for example Cyrillic "о" instead of Latin "o") break it.
const bad = [...key].findIndex(
  (c) => c.charCodeAt(0) > 126 || c.charCodeAt(0) < 33,
)
if (bad >= 0) {
  const ch = [...key][bad]
  console.log(
    `The key has a wrong character at position ${bad + 1}: "${ch}" (code ${ch.charCodeAt(0)}).`,
  )
  console.log(
    'It probably looks like a normal Latin letter but is not. Copy the key again straight from Botxon, do not type it.',
  )
  process.exit(1)
}

const res = await fetch('https://botxon.chat/api/gateway/v1/invoices', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: 'Bearer ' + key,
  },
  body: JSON.stringify({
    amount: 1000,
    description: 'Order test',
    orderRef: 'test-' + Date.now(),
  }),
})

const text = await res.text()
console.log('HTTP status:', res.status)

if (res.ok) {
  const inv = JSON.parse(text)
  console.log('Invoice id :', inv.id)
  console.log('Amount     :', inv.amount)
  console.log('Short URL  :', inv.shortUrl)
  console.log('\n-> The key works.')
  console.log(
    '-> Open the Short URL on your phone, choose your bank and try to pay.',
  )
  console.log(
    '   This invoice was created by the documentation example code, not by Playgrid.',
  )
} else {
  console.log(text.length > 300 ? text.slice(0, 300) + ' ...' : text)
  if (res.status === 401)
    console.log('\n-> 401: the API key is missing or wrong.')
  else if (res.status === 400) console.log('\n-> 400: the amount is invalid.')
  else if (res.status === 429)
    console.log('\n-> 429: too many requests, wait a minute.')
  else if (res.status === 502)
    console.log('\n-> 502: QPay could not create the invoice, try again.')
}
