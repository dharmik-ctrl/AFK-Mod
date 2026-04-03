const express = require('express');
const mineflayer = require('mineflayer');
const { pathfinder, Movements } = require('mineflayer-pathfinder');
const { GoalBlock } = require('mineflayer-pathfinder').goals;
const crypto = require('crypto');
const config = require('./settings.json');

const app = express();
app.get('/', (req, res) => res.send('Bot is running'));
app.listen(5000, () => console.log('Web server running on port 5000'));

function getOfflineUUID(username) {
  const hash = crypto.createHash('md5').update(`OfflinePlayer:${username}`).digest();
  hash[6] = (hash[6] & 0x0f) | 0x30;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.toString('hex');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20,32)}`;
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function createBot() {
  const bot = mineflayer.createBot({
    username: config['bot-account'].username,
    password: config['bot-account'].password,
    auth: config['bot-account'].type || 'offline',
    host: config.server.ip,
    port: config.server.port,
    version: config.server.version,
    uuid: getOfflineUUID(config['bot-account'].username),
    physicsEnabled: true
  });

  bot.loadPlugin(pathfinder);

  bot.once('spawn', async () => {
    console.log('[BotLog] Bot joined the server');

    const mcData = require('minecraft-data')(bot.version);
    const movements = new Movements(bot, mcData);
    bot.pathfinder.setMovements(movements);

    if (config.utils['auto-auth'] && config.utils['auto-auth'].enabled) {
      console.log('[INFO] Running auto-auth');
      const authPass = config.utils['auto-auth'].password;
      await sleep(500);
      bot.chat(`/register ${authPass} ${authPass}`);
      bot.chat(`/login ${authPass}`);
      console.log('[Auth] Auth commands sent');
    }

    if (config.utils['chat-messages'] && config.utils['chat-messages'].enabled) {
      console.log('[INFO] Chat messages module started');
      const messages = config.utils['chat-messages'].messages;
      if (config.utils['chat-messages'].repeat) {
        const delay = config.utils['chat-messages']['repeat-delay'];
        let i = 0;
        setInterval(() => {
          bot.chat(messages[i]);
          i = (i + 1) % messages.length;
        }, delay * 1000);
      } else {
        messages.forEach(msg => bot.chat(msg));
      }
    }

    if (config.position && config.position.enabled) {
      console.log(`[INFO] Moving to position (${config.position.x}, ${config.position.y}, ${config.position.z})`);
      bot.pathfinder.setMovements(movements);
      bot.pathfinder.setGoal(new GoalBlock(config.position.x, config.position.y, config.position.z));
    }

    if (config.utils['anti-afk'] && config.utils['anti-afk'].enabled) {
      console.log('[INFO] Anti-AFK started with realistic movement');
      startRealisticMovement(bot);
    }
  });

  bot.on('health', () => {
    if (bot.health < 5) {
      console.log('[BotLog] Low health, attempting to move away');
      bot.setControlState('back', true);
      setTimeout(() => bot.setControlState('back', false), 500);
    }
  });

  bot.on('entityHurt', (entity) => {
    if (entity === bot.entity) {
      handleKnockback(bot);
    }
  });

  bot.on('forcedMove', () => {
    handleKnockback(bot);
  });

  bot.on('kicked', (reason) => {
    console.log(`[BotLog] Bot was kicked: ${reason}`, '[ERROR]');
  });

  bot.on('end', () => {
    console.log(`[BotLog] Connection ended`, '[ERROR]');
    if (config.utils['auto-reconnect']) {
      setTimeout(() => createBot(), config.utils['auto-reconnect-delay']);
    }
  });

  bot.on('error', (err) => {
    console.log('[ERROR]', `${err}`, '[ERROR]');
  });

  bot.on('chat', (username, message) => {
    if (config.utils['chat-log']) {
      console.log(`[Chat] <${username}> ${message}`);
    }
  });
}

function handleKnockback(bot) {
  console.log('[BotLog] Knockback detected, responding');
  const direction = Math.random();

  bot.clearControlStates();

  if (direction < 0.25) {
    bot.setControlState('jump', true);
    setTimeout(() => bot.setControlState('jump', false), 300);
  } else if (direction < 0.5) {
    bot.setControlState('forward', true);
    bot.setControlState('jump', true);
    setTimeout(() => {
      bot.setControlState('forward', false);
      bot.setControlState('jump', false);
    }, 400);
  } else if (direction < 0.75) {
    bot.setControlState('back', true);
    setTimeout(() => bot.setControlState('back', false), 400);
  } else {
    const strafe = Math.random() < 0.5 ? 'left' : 'right';
    bot.setControlState(strafe, true);
    bot.setControlState('jump', true);
    setTimeout(() => {
      bot.setControlState(strafe, false);
      bot.setControlState('jump', false);
    }, 350);
  }
}

async function startRealisticMovement(bot) {
  const sneak = config.utils['anti-afk'].sneak || false;

  while (true) {
    try {
      await sleep(randomInt(3000, 8000));
      if (!bot.entity) break;

      const action = randomInt(1, 6);

      if (action === 1) {
        const yaw = Math.random() * Math.PI * 2;
        const pitch = (Math.random() - 0.5) * Math.PI * 0.5;
        bot.look(yaw, pitch, false);
        await sleep(500);
        bot.setControlState('forward', true);
        await sleep(randomInt(800, 2000));
        bot.setControlState('forward', false);

      } else if (action === 2) {
        bot.setControlState('jump', true);
        await sleep(200);
        bot.setControlState('jump', false);

      } else if (action === 3) {
        bot.setControlState('forward', true);
        bot.setControlState('jump', true);
        await sleep(300);
        bot.setControlState('jump', false);
        await sleep(randomInt(400, 1000));
        bot.setControlState('forward', false);

      } else if (action === 4 && sneak) {
        bot.setControlState('sneak', true);
        await sleep(randomInt(1000, 3000));
        bot.setControlState('sneak', false);

      } else if (action === 5) {
        const strafe = Math.random() < 0.5 ? 'left' : 'right';
        bot.setControlState(strafe, true);
        await sleep(randomInt(300, 800));
        bot.setControlState(strafe, false);

      } else {
        const yaw = Math.random() * Math.PI * 2;
        const pitch = (Math.random() * 0.5 - 0.25);
        bot.look(yaw, pitch, true);
      }

    } catch (e) {
      break;
    }
  }
}

createBot();
