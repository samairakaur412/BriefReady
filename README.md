# BriefReady

**No quote, no claim.** BriefReady turns one messy client message into a project brief that shows what the client confirmed, what is unclear, and what nobody has decided yet.

**Live site:** https://briefready-black-six.vercel.app

Built by Team WE BYTE.

## How it works

1. The user pastes a client message.
2. Gemini suggests possible requirements, each with a quote.
3. Our own code checks every suggestion against the client's exact words.
4. Each point is labelled:
   - **Confirmed:** the client clearly said it
   - **Unclear:** the client said it, but the wording is vague or uncertain
   - **Missing:** an important decision the client never mentioned
   - **Blocked:** the AI suggested it without support from the message
5. The user gets questions for the client, a brief and a checklist.
6. The user can edit the result: answer questions, add the client's reply, see and change earlier answers, reword, relabel, add or remove items, and adjust message/deadline dates via the checklist date pickers (relative phrases like "in 2 weeks" are worked out automatically). Their words are always marked as theirs, and the brief, questions and checklist update.

The AI only suggests. Plain, tested code decides the label.

## Tech stack

| Part | Tool |
| --- | --- |
| Website and API | Next.js, React, TypeScript |
| Styling | Tailwind CSS |
| AI | Google Gemini API |
| Data checks | Zod |
| Tests | Vitest |
| Hosting | Vercel |

## Run it on your computer

You need Node.js 22 or higher.

```bash
git clone https://github.com/samairakaur412/BriefReady.git briefready
cd briefready
npm install
```

Create a file named `.env.local` with your own Gemini key:

```
GEMINI_API_KEY=your_key_here
```

Without a key (or if the AI is busy after automatic retries), "Try a sample" still works, and checking your own message falls back to rules-only mode to flag vague words and gaps. To use other models, add `GEMINI_MODEL` and `GEMINI_FALLBACK_MODELS`.

Then run:

```bash
npm run dev
```

Run the tests with `npm test`.

## Safety and privacy

- The API key is stored on the server and never sent to the browser.
- Messages are limited to 5,000 characters.
- Each visitor can make 10 requests per minute.
- Work is kept in the browser tab only, so a refresh keeps it and closing the tab clears it. We have no database, and our code does not log client messages.
- Messages are sent to Google Gemini. On its free tier Google may use them to improve its products, so the page asks people to remove private details first.

## Testing

- Automated tests cover quotes, numbers, dates, "no" and "maybe".
- 14 client messages have hand-checked labels. Our goal is 30.
- The rate limit was tested on the live site: 10 requests passed and the next 3 were blocked.

## Known limitations

- Comparisons such as "like H&M" are not flagged as unclear.
- Vague words are found from a fixed English list, so other wording can be missed.
- In "No login, no payments and a gallery", the gallery is marked Unclear.

## Team

| Member | Work |
| --- | --- |
| Samaira Kaur | Project setup, API, fact-checking rules, tests, deployment |
| Ishita Garg | Website screens and Gemini integration |
| Akshitaa Saikia | Questions, brief and checklist |

## AI and tools disclosure

Claude (Anthropic) helped plan the project and wrote starter code for the API, the checking rules and the tests, and helped draft this README. The team reviewed and tested the code. The project was started with `create-next-app`. The website screens and the Gemini integration are carried over from an earlier version of BriefReady made by Ishita with Claude Code, then adapted to this project's API.