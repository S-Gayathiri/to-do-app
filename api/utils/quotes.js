const motivationalQuotes = [
  "Do it now! No excuses! 🔥",
  "This is a high priority task! Let's get it done! 🚀",
  "You've got this! Crush this task! 💪",
  "No more procrastinating. Execute! ⚡",
  "Don't wait for the perfect moment. Take the moment! 🎯",
  "Action cures fear. Start now! 💥",
  "Momentum is your best friend. Start! 🚂",
  "You are capable of amazing things today! ✨",
  "One step closer to your goals! 🏆",
  "Focus. Execute. Win. 🏅",
  "Focus time. Deep work ahead. 🧠",
  "No rush, just focus. You've got this. 🧘",
  "Quality over speed. Give this your best. 🌟",
  "Step by step, building momentum. 🛤️",
  "Focus on what truly matters. 🧭",
  "Quick win time. Get it out of the way! ⚡",
  "Knock this out quickly! 🥊",
  "Done is better than perfect! ✔️",
  "Keep your momentum, make it happen! 🏁"
];

export function getRandomQuote() {
  return motivationalQuotes[Math.floor(Math.random() * motivationalQuotes.length)];
}
