# tasks

Keep a task list in a JSON file. No dependencies.

```sh
node src/cli.ts add "Water the plants" --due 2025-03-01
node src/cli.ts list
node src/cli.ts done 1
```

Tasks are saved to `tasks.json` in the current directory, or to `$TASKS_FILE`.
See [docs/usage.md](docs/usage.md) for every command.
