import { createServer } from 'node:http'

/*
 * Локальна заглушка сервісу Crossref для наскрізних тестів. Відповідає у форматі
 * справжнього API (https://api.crossref.org/works) записами реальних публікацій,
 * тому тести не залежать від мережі. Режим «сервіс недоступний» вмикається запитом
 * POST /__down і вимикається запитом POST /__up.
 */

const PORT = Number(process.env.STUB_PORT ?? 3191)

const ITEMS = [
  {
    DOI: '10.1038/nature14539',
    URL: 'https://doi.org/10.1038/nature14539',
    type: 'journal-article',
    title: ['Deep learning'],
    author: [
      { given: 'Yann', family: 'LeCun' },
      { given: 'Yoshua', family: 'Bengio' },
      { given: 'Geoffrey', family: 'Hinton' },
    ],
    issued: { 'date-parts': [[2015, 5, 27]] },
    'container-title': ['Nature'],
    volume: '521',
    issue: '7553',
    page: '436-444',
    publisher: 'Springer Science and Business Media LLC',
  },
  {
    DOI: '10.1145/3377811.3380330',
    URL: 'https://doi.org/10.1145/3377811.3380330',
    type: 'proceedings-article',
    title: ['A tale from the trenches'],
    author: [
      { given: 'Souti', family: 'Chattopadhyay' },
      { given: 'Nicholas', family: 'Nelson' },
    ],
    issued: { 'date-parts': [[2020, 6, 27]] },
    'container-title': ['Proceedings of the ACM/IEEE 42nd International Conference on Software Engineering'],
    page: '654-665',
    publisher: 'ACM',
  },
]

let down = false

const server = createServer((request, response) => {
  const url = new URL(request.url ?? '/', `http://localhost:${PORT}`)
  const send = (status, body) => {
    response.writeHead(status, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(body))
  }

  if (request.method === 'POST' && url.pathname === '/__down') {
    down = true
    return send(200, { down })
  }
  if (request.method === 'POST' && url.pathname === '/__up') {
    down = false
    return send(200, { down })
  }
  if (down) return send(503, { status: 'error', message: 'Service Unavailable' })

  if (url.pathname === '/works') {
    const query = (url.searchParams.get('query.bibliographic') ?? '').toLowerCase()
    const words = query.split(/\s+/).filter(Boolean)
    const items = ITEMS.filter((item) => words.some((word) => item.title[0].toLowerCase().includes(word)))
    return send(200, { status: 'ok', message: { items } })
  }
  if (url.pathname.startsWith('/works/')) {
    const doi = decodeURIComponent(url.pathname.slice('/works/'.length)).toLowerCase()
    const item = ITEMS.find((candidate) => candidate.DOI.toLowerCase() === doi)
    return item ? send(200, { status: 'ok', message: item }) : send(404, { status: 'error' })
  }
  return send(404, { status: 'error' })
})

server.listen(PORT, () => console.log(`Заглушка Crossref: http://localhost:${PORT}`))
