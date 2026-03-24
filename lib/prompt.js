import readline from 'readline';
import chalk from 'chalk';

// All UI/progress output goes to stderr so stdout can be redirected cleanly
export const ui = (msg = '') => process.stderr.write(msg + '\n');

/**
 * Prompt the user for a single-key answer from a set of valid keys.
 * Prompts are written to stderr so stdout can be freely redirected.
 */
export async function ask(question, validKeys) {
  const keysDisplay = validKeys.join('/');
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stderr,
      terminal: false,
    });

    rl.once('close', () => {});

    const prompt = () => {
      rl.question(`${question} [${keysDisplay}]: `, (answer) => {
        rl.close();
        const key = answer.trim().toLowerCase();
        if (validKeys.includes(key)) {
          resolve(key);
        } else {
          ui(chalk.dim(`  Please enter one of: ${keysDisplay}`));
          ask(question, validKeys).then(resolve);
        }
      });
    };
    prompt();
  });
}
