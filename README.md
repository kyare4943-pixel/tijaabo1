# Discord 2v2 Battle of Brains Bot

This project is a simple Discord bot for a 2v2 trivia battle event. It uses Somali-language questions and private DMs for the round prompts.

## Features

- Create a battle session in a Discord channel
- Let two teams join as Red and Blue
- Send the round question privately to every team member via DM
- Accept answers from DMs
- Award 1 point for a correct answer, or 2 points for a bonus round
- Support a steal mechanic when the opposing team answers correctly after a wrong attempt

## Setup

1. Install dependencies:
   `npm install`
2. Copy `.env.example` to `.env` and fill in your Discord values.
3. Start the bot:
   `npm start`

## Slash commands

- `/battle-setup` — create a new battle session in the current channel
- `/battle-join team:red|blue` — join a team
- `/battle-start` — start the first round
- `/battle-next` — start the next round
- `/battle-score` — display the current scoreboard
