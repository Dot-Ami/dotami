# Tools for Claude

Two small MCP servers that let Claude, or any program that speaks MCP, look things up for you. Both
only read. Neither sends, files, posts or changes anything.

| Server | What it does | Goes online? |
| --- | --- | --- |
| `civic-trace-records` | Reads the records on this computer, through the same code and the same rules as the pages | Never |
| `civic-trace-outside` | Asks three public registers about organisations already in those records | Yes, only to the sites below |

## Turn them on

First get the records: `npm install`, then `npm run data` in the `civic` folder.

**Claude Code.** Start it inside the `civic` folder. It finds `.mcp.json` there and asks you before
using each server.

**Claude Desktop.** Settings → Developer → Edit Config, and add this with your own full path in both
places. Then quit Claude completely and open it again.

```json
{
  "mcpServers": {
    "civic-trace-records": { "command": "node", "args": ["--no-warnings", "/full/path/to/civic/mcp/main.ts", "records"] },
    "civic-trace-outside": { "command": "node", "args": ["--no-warnings", "/full/path/to/civic/mcp/main.ts", "outside"] }
  }
}
```

On Windows, write the path with forward slashes or double backslashes. Behind a proxy, add
`"env": { "NODE_USE_ENV_PROXY": "1", "HTTPS_PROXY": "http://your-proxy:port" }` to the second one. After
you rebuild the records, the tools read the new ones without a restart.

What you ask, and what the tools answer, goes to Claude. It leaves your computer the same way anything
you type to Claude does. The app itself has no Claude in it.

## Try asking

- "Follow the money for the Town of Banff, and tell me what the records don't show." There is a ready
  prompt for this, called *Follow the money*.
- "What is worth asking about how Infrastructure buys, and what are the ordinary reasons?"
- "Who was the infrastructure minister on 1 May 2020?"
- "Does this supplier have federal contracts too? Which company is it part of?"

## The tools

| On this computer | |
| --- | --- |
| `search_organisations`, `get_organisation` | Find one, then everything on record: grants, payments, contracts, spellings joined, open questions |
| `get_supplier_payments` | Who a department paid in a year |
| `list_questions`, `get_question` | Patterns worth asking about, with their rows, ordinary reasons and next steps when someone won't answer |
| `find_public_office` | Public offices held under a first and last name |
| `who_was_minister` | The minister answering for a department on a day |
| `list_sources` | Every file, when it was read, and the registers to search by hand |

| Outside | Asks |
| --- | --- |
| `find_federal_contracts` | Federal contracts over $10,000, wherever in Canada the supplier bills from |
| `find_federal_grants` | Federal grants and contributions |
| `find_company` | Registered name, former names, number, status and head office |
| `get_company_family` | Parent companies and subsidiaries, as the company reports them |
| `find_old_copies` | Dated copies of an official page, to see when it changed |

A large supplier can take several calls to read in full. Until then the answer says it isn't complete.

## The only sites it can ask

| Site | Wait between requests | Licence |
| --- | --- | --- |
| `open.canada.ca` | 20 seconds | Open Government Licence – Canada |
| `api.gleif.org` | 2 seconds | CC0 (free to use) |
| `web.archive.org` | 5 seconds | Links only: nothing is copied |

The list is in the code ([polite.ts](polite.ts)), so a request to any other site is refused whatever
Claude asks for. It doesn't follow redirects, stops for at least ten minutes when a site says to slow
down, and tells each site only "civic-trace-prototype". Two copies running at once share the waits.

`find_old_copies` has been tested only against invented answers, because the Internet Archive couldn't
be reached where this was built. The other four were tried on the real sites on 24 December 2026.

## What it won't do

- **No outside tool takes a person's name.** Only `find_public_office` does, and it looks in a file on
  this computer. The outside tools take an organisation from our records, a company number, or the
  address of an official page.
- **A firm that looks named after its owner isn't looked up,** whatever its size: one with a first and a
  last name in it, or one professional's own corporation. The test can miss one, and a firm with only a
  surname, such as "Quillfeather Farms Ltd.", is looked up. It also stops some well-known companies.
  Those can be looked up by hand, on the page the answer gives.
- **The address given to `find_old_copies` is sent as it is.** It is refused if it is a search, or if it
  holds the first and last name of someone in our list of offices. Any other name in it would be sent.
- **Other names stay behind.** When a federal search brings back a name we can't match to the
  organisation, the answer says how many rows there were and not whose. A company whose name may be a
  person's shows only as a link to its public register page. The test for that is a small model, so it
  can miss one.
- **It can't find where someone lives or is,** their family, phone, email, accounts or face. There is no
  tool for it, and none should be added.

These limits are in the code and tested. Claude is also told them, but that isn't what we rely on.

## Other people's tools we looked at

We read about thirty on 24 December 2026 and connected none. Most are one person's wrapper around a
public site, or a middleman that would see every company you look at.

| Tool | Why not |
| --- | --- |
| Username, email and phone finders (Maigret, Sherlock, Holehe, mosint, user-scanner, OpenOSINT) | They find a private person's accounts, including on dating sites |
| Breach and dark-web search | It runs on stolen private data |
| People-search and face-search services | They profile private people for a fee, and see every search |
| OpenSanctions' own server | Well made, but it screens people and returns family links. A version limited to companies would be worth adding once its data licence is checked |
| General open-data servers (ckan-mcp-server, MapleStats, mcp-canada) | One pretends to be a web browser. Two call the part of open.alberta.ca that its rules close to programs |
| Paid gateways (Pipeworx, Apify and others) | A middleman for data the publisher gives away |

To add one yourself, read its code first, fix its exact version, and run it on your own computer.

## Check it

`npx vitest run tests/mcp.spec.ts`. The tests start both servers the way Claude does, and use invented
records and invented answers. None of them goes online.
