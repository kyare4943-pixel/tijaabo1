require('dotenv').config();

const {
  Client,
  GatewayIntentBits,
  Partials,
  Events,
  SlashCommandBuilder,
  ChannelType,
  EmbedBuilder,
  REST,
  Routes,
} = require('discord.js');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.DirectMessages,
    GatewayIntentBits.GuildMembers,
  ],
  partials: [Partials.Channel],
});

const sessions = new Map();

const questionBank = [
  {
    category: 'General Knowledge',
    prompt: 'Waa maxay caasimadda Soomaaliya?',
    answer: 'Muqdisho',
    bonus: false,
  },
  {
    category: 'Riddles',
    prompt: 'Waxaan leeyahay afar lug, laakiin ma socdo. Maxay tahay?',
    answer: 'Miis',
    bonus: false,
  },
  {
    category: 'Guess the Word',
    prompt: 'Magaca 5 xaraf ah ee lagu magacaabo badda weyn oo ka baxa dunida.',
    answer: 'Badweyn',
    bonus: false,
  },
  {
    category: 'Emoji Challenges',
    prompt: 'Waa maxay macnaha emoji-ga 🌞📚?',
    answer: 'Sabah iyo buug',
    bonus: false,
  },
  {
    category: 'Flags & Geography',
    prompt: 'Waa maxay dalka uu calanka ku jiro 3 midab oo casaan, caddaan iyo cagaar?',
    answer: 'Iraq',
    bonus: false,
  },
  {
    category: 'Speed Rounds',
    prompt: 'Waa maxay tirada maalmood ee toddobaad?',
    answer: '7',
    bonus: true,
  },
  {
    category: 'General Knowledge',
    prompt: 'Waa maxay summada biyaha oo ka baxa badda?',
    answer: 'Tufaax',
    bonus: false,
  },
  {
    category: 'Riddles',
    prompt: 'Anigu waxaan ku noolahay dhagax, laakiin ma ahan dhagax. Maxaan ahay?',
    answer: 'Caws',
    bonus: false,
  },
  {
    category: 'Guess the Song',
    prompt: 'Waa hees caan ah oo ku saabsan “sida xiddig oo kale”?',
    answer: 'Stars',
    bonus: false,
  },
  {
    category: 'General Knowledge',
    prompt: 'Waa maxay midabka caanka ah ee cirka?',
    answer: 'Buluug',
    bonus: false,
  },
];

function createSession(guildId, channelId, hostId) {
  return {
    guildId,
    channelId,
    hostId,
    teams: {
      red: { players: [] },
      blue: { players: [] },
    },
    scores: { red: 0, blue: 0 },
    round: 0,
    state: 'waiting',
    currentQuestion: null,
    roundActive: false,
    timer: null,
    lastWrongTeam: null,
  };
}

function getRandomQuestion() {
  const index = Math.floor(Math.random() * questionBank.length);
  const question = questionBank[index];
  return {
    ...question,
    bonus: question.bonus || Math.random() < 0.25,
  };
}

function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .trim();
}

function getTeamForUser(session, userId) {
  if (session.teams.red.players.includes(userId)) return 'red';
  if (session.teams.blue.players.includes(userId)) return 'blue';
  return null;
}

async function sendPrivateQuestion(session, question) {
  const channel = await client.channels.fetch(session.channelId).catch(() => null);
  const bonusText = question.bonus ? '⭐ Bonus round: 2 dhibco' : '⭐ Round caadi ah: 1 dhibco';
  const body = `🧠 ${question.category}\n${question.prompt}\n\n${bonusText}\n\nFadlan jawaab ku diiri DM-ga bot-ka. Waqtiga: 30 seconds.`;

  for (const teamName of ['red', 'blue']) {
    for (const playerId of session.teams[teamName].players) {
      const user = await client.users.fetch(playerId).catch(() => null);
      if (!user) continue;
      try {
        await user.send(body);
      } catch (error) {
        console.error(`Failed to DM ${playerId}:`, error.message);
      }
    }
  }

  if (channel?.isTextBased()) {
    await channel.send(`🧠 Round ${session.round} waxa la diray su'aalaha DM-ga kooxda. Waqtiga ayaa bilaabmay.`);
  }
}

async function finishRound(session, reason) {
  if (!session.roundActive) return;

  clearTimeout(session.timer);
  session.roundActive = false;
  session.state = 'waiting';

  const channel = await client.channels.fetch(session.channelId).catch(() => null);
  const embed = new EmbedBuilder()
    .setTitle('🏁 Round Dhammaaday')
    .setColor(0x5865f2)
    .addFields(
      { name: 'Red', value: String(session.scores.red), inline: true },
      { name: 'Blue', value: String(session.scores.blue), inline: true },
      { name: 'Sababta', value: reason }
    );

  if (channel?.isTextBased()) {
    await channel.send({ embeds: [embed] });
  }
}

async function startRound(session) {
  if (session.teams.red.players.length < 1 || session.teams.blue.players.length < 1) {
    throw new Error('Labada kooxood waa inay lahaadaan ugu yaraan hal ciyaaryahan.');
  }

  session.round += 1;
  session.state = 'question';
  session.roundActive = true;
  session.currentQuestion = getRandomQuestion();
  session.lastWrongTeam = null;
  session.answerAttempts = [];

  await sendPrivateQuestion(session, session.currentQuestion);

  session.timer = setTimeout(() => {
    finishRound(session, 'Waqtiga dhammaaday. Ma jiro jawaab sax ah.');
  }, 30000);
}

async function announceResult(session, team, points, reason) {
  if (!session.roundActive) return;

  const channel = await client.channels.fetch(session.channelId).catch(() => null);
  const embed = new EmbedBuilder()
    .setTitle('✅ Jawaab sax ah')
    .setColor(team === 'red' ? 0xff4d4d : 0x4d79ff)
    .addFields(
      { name: 'Koox', value: team === 'red' ? 'Red' : 'Blue', inline: true },
      { name: 'Dhibco', value: String(points), inline: true },
      { name: 'Sababta', value: reason }
    );

  session.scores[team] += points;
  session.roundActive = false;
  session.state = 'waiting';
  clearTimeout(session.timer);

  if (channel?.isTextBased()) {
    await channel.send({ embeds: [embed] });
  }
}

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`Ready as ${readyClient.user.tag}`);

  const token = process.env.DISCORD_TOKEN;
  const clientId = process.env.CLIENT_ID;
  const guildId = process.env.GUILD_ID;

  if (!token || !clientId) {
    console.warn('DISCORD_TOKEN or CLIENT_ID is missing. Slash commands will not be registered.');
    return;
  }

  const commands = [
    new SlashCommandBuilder().setName('battle-setup').setDescription('Abuur kulankii Battle of Brains').toJSON(),
    new SlashCommandBuilder()
      .setName('battle-join')
      .setDescription('Ku biir koox Red ama Blue')
      .addStringOption((option) =>
        option.setName('team').setDescription('Kooxda aad rabto').setRequired(true).addChoices(
          { name: 'Red', value: 'red' },
          { name: 'Blue', value: 'blue' }
        )
      )
      .toJSON(),
    new SlashCommandBuilder().setName('battle-start').setDescription('Bilaab round-ka koowaad').toJSON(),
    new SlashCommandBuilder().setName('battle-next').setDescription('Bilow round-ka xiga').toJSON(),
    new SlashCommandBuilder().setName('battle-score').setDescription('Muuji dhibcaha').toJSON(),
  ];

  const rest = new REST({ version: '10' }).setToken(token);

  try {
    if (guildId) {
      await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: commands });
      console.log('Slash commands registered for guild.');
    } else {
      await rest.put(Routes.applicationCommands(clientId), { body: commands });
      console.log('Slash commands registered globally.');
    }
  } catch (error) {
    console.error('Failed to register slash commands:', error);
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  const { commandName, guildId, channelId, user } = interaction;

  if (commandName === 'battle-setup') {
    if (!guildId) {
      await interaction.reply({ content: 'Tani waxay u baahan tahay server.', ephemeral: true });
      return;
    }

    const session = sessions.get(`${guildId}:${channelId}`) || createSession(guildId, channelId, user.id);
    sessions.set(`${guildId}:${channelId}`, session);
    await interaction.reply({ content: '⚔️ Battle ayaa la abuuray. Isticmaal /battle-join si aad koox u biirto.', ephemeral: false });
    return;
  }

  if (commandName === 'battle-join') {
    const session = sessions.get(`${guildId}:${channelId}`);
    if (!session) {
      await interaction.reply({ content: 'Marka hore abuur battle-ka /battle-setup.', ephemeral: true });
      return;
    }

    const team = interaction.options.getString('team');
    const currentTeam = getTeamForUser(session, user.id);
    if (currentTeam) {
      await interaction.reply({ content: `Waad hore ugu biirtay ${currentTeam === 'red' ? 'Red' : 'Blue'}.`, ephemeral: true });
      return;
    }

    if (!session.teams[team]) {
      await interaction.reply({ content: 'Koox sax ah dooro.', ephemeral: true });
      return;
    }

    session.teams[team].players.push(user.id);
    await interaction.reply({ content: `✅ Waad ku biirtay ${team === 'red' ? 'Red' : 'Blue'}.`, ephemeral: false });
    return;
  }

  if (commandName === 'battle-start') {
    const session = sessions.get(`${guildId}:${channelId}`);
    if (!session) {
      await interaction.reply({ content: 'Marka hore abuur battle-ka /battle-setup.', ephemeral: true });
      return;
    }

    if (session.state === 'question') {
      await interaction.reply({ content: 'Round ayaa hadda socota. Isticmaal /battle-next ka dib.', ephemeral: true });
      return;
    }

    try {
      await interaction.reply({ content: '🧠 Round ayaa bilaabmaya. Su’aalaha ayaa la diray DM-ga.', ephemeral: false });
      await startRound(session);
    } catch (error) {
      await interaction.followUp({ content: `Khalad: ${error.message}`, ephemeral: true });
    }
    return;
  }

  if (commandName === 'battle-next') {
    const session = sessions.get(`${guildId}:${channelId}`);
    if (!session) {
      await interaction.reply({ content: 'Marka hore abuur battle-ka /battle-setup.', ephemeral: true });
      return;
    }

    try {
      await interaction.reply({ content: '🧠 Round-ka xiga ayaa bilaabmaya.', ephemeral: false });
      await startRound(session);
    } catch (error) {
      await interaction.followUp({ content: `Khalad: ${error.message}`, ephemeral: true });
    }
    return;
  }

  if (commandName === 'battle-score') {
    const session = sessions.get(`${guildId}:${channelId}`);
    if (!session) {
      await interaction.reply({ content: 'Ma jiro battle ku jira kanaalkan.', ephemeral: true });
      return;
    }

    const embed = new EmbedBuilder()
      .setTitle('📊 Dhibcaha')
      .setColor(0x57f287)
      .addFields(
        { name: 'Red', value: String(session.scores.red), inline: true },
        { name: 'Blue', value: String(session.scores.blue), inline: true },
        { name: 'Round', value: String(session.round), inline: true }
      );

    await interaction.reply({ embeds: [embed], ephemeral: false });
  }
});

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot) return;
  if (message.channel.type !== ChannelType.DM) return;

  const session = Array.from(sessions.values()).find((item) => {
    const team = getTeamForUser(item, message.author.id);
    return team && item.state === 'question' && item.roundActive;
  });

  if (!session) {
    await message.reply('Ma jiro round firfircoon oo aad kaga jawaabi karto.');
    return;
  }

  const team = getTeamForUser(session, message.author.id);
  if (!team) return;

  const answer = normalize(message.content);
  const expected = normalize(session.currentQuestion.answer);

  if (!answer) return;

  if (answer === expected) {
    const points = session.currentQuestion.bonus ? 2 : 1;
    await message.reply(`✅ Jawaab sax ah! ${team === 'red' ? 'Red' : 'Blue'} waxay helaysaa ${points} dhibco.`);
    await announceResult(session, team, points, 'Jawaab sax ah oo laga helay DM.');
    return;
  }

  if (session.lastWrongTeam !== team) {
    session.lastWrongTeam = team;
    await message.reply('❌ Jawaab khalad ah. Kooxda kale waxay heli kartaa fursad lagu xado.');
  } else {
    await message.reply('❌ Jawaab kale oo khalad ah. Waqtiga wali wuu socdaa.');
  }
});

client.login(process.env.DISCORD_TOKEN).catch((error) => {
  console.error('Failed to login:', error);
  process.exit(1);
});
