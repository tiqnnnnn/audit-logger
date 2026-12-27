require('dotenv').config();
const {
  Client,
  GatewayIntentBits,
  Events,
  EmbedBuilder,
  AuditLogEvent,
} = require('discord.js');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildMembers,
  ],
});

const SUSPICIOUS_ACCOUNT_DAYS = 7;

const ACTION_NAMES = Object.fromEntries(
  Object.entries(AuditLogEvent).map(([key, value]) => [value, key])
);

const COLORS = {
  create: 0x57f287,  // Green
  update: 0xfee75c,  // Yellow
  delete: 0xed4245,  // Red
  warning: 0xf26522, // Orange
  default: 0x5865f2, // Blurple
};

function getColorForAction(action) {
  const name = ACTION_NAMES[action] || '';
  if (name.includes('Delete') || name.includes('Ban') || name.includes('Kick') || name.includes('Remove')) {
    return COLORS.delete;
  }
  if (name.includes('Create') || name.includes('Add')) {
    return COLORS.create;
  }
  if (name.includes('Update')) {
    return COLORS.update;
  }
  return COLORS.default;
}

client.once(Events.ClientReady, (readyClient) => {
  console.log(`Logged in as ${readyClient.user.tag}`);
});

// 1. Audit log entries with color coding
client.on(Events.GuildAuditLogEntryCreate, async (auditLog, guild) => {
  const logChannel = guild.channels.cache.get(process.env.LOG_CHANNEL_ID);
  if (!logChannel) return;

  const actionName = ACTION_NAMES[auditLog.action] ?? `Action ${auditLog.action}`;

  const changesText = auditLog.changes?.length
    ? auditLog.changes
        .map((c) => `• **${c.key}**: \`${c.old ?? 'none'}\` → \`${c.new ?? 'none'}\``)
        .join('\n')
    : 'None';

  const embed = new EmbedBuilder()
    .setTitle(actionName)
    .setColor(getColorForAction(auditLog.action))
    .addFields(
      {
        name: 'Executor',
        value: auditLog.executorId
          ? `<@${auditLog.executorId}> (\`${auditLog.executorId}\`)`
          : 'Unknown',
        inline: true,
      },
      {
        name: 'Target ID',
        value: auditLog.targetId ? `\`${auditLog.targetId}\`` : 'N/A',
        inline: true,
      },
      {
        name: 'Reason',
        value: auditLog.reason || 'None provided',
        inline: false,
      },
      {
        name: 'Changes',
        value: changesText.slice(0, 1024),
        inline: false,
      }
    )
    .setTimestamp();

  await logChannel.send({ embeds: [embed] });
});

// 2. Flag newly created / suspicious accounts on join
client.on(Events.GuildMemberAdd, async (member) => {
  const logChannel = member.guild.channels.cache.get(process.env.LOG_CHANNEL_ID);
  if (!logChannel) return;

  const accountAgeDays =
    (Date.now() - member.user.createdTimestamp) / (1000 * 60 * 60 * 24);
  const isNewAccount = accountAgeDays < SUSPICIOUS_ACCOUNT_DAYS;
  const hasDefaultAvatar = !member.user.avatar;

  if (!isNewAccount && !hasDefaultAvatar) return;

  const flags = [];
  if (isNewAccount) {
    flags.push(`Account is only **${accountAgeDays.toFixed(1)} days** old (< ${SUSPICIOUS_ACCOUNT_DAYS} days)`);
  }
  if (hasDefaultAvatar) {
    flags.push('Uses default Discord avatar');
  }

  const embed = new EmbedBuilder()
    .setTitle('Suspicious Account Flagged')
    .setColor(COLORS.warning)
    .setThumbnail(member.user.displayAvatarURL())
    .addFields(
      { name: 'User', value: `${member.user} (\`${member.user.id}\`)`, inline: true },
      {
        name: 'Account Created',
        value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`,
        inline: true,
      },
      { name: 'Flags', value: flags.map((f) => `• ${f}`).join('\n'), inline: false }
    )
    .setTimestamp();

  await logChannel.send({ embeds: [embed] });
});

client.login(process.env.DISCORD_TOKEN);