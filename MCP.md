# Connect an AI assistant to Team Task Manager

The app serves an MCP server at `/api/mcp`. People sign in with their own account.

## One-time setup (administrator)

Before anything else, turn off public sign-up (Authentication > Sign In / Providers > "Allow new users to sign up"),
because anyone who can create an account can read and change the team's data.

1. Deploy the app to a public HTTPS address.
2. Supabase dashboard > Authentication > URL Configuration: set **Site URL** to that address.
3. Supabase dashboard > Authentication > OAuth Server: turn it on, set the authorization path to
   `/oauth/consent`, and allow **Dynamic Client Registration**.

## Each person

Click your profile in the app to see the address, the command and whether an assistant is connected.

- **Agents that take an address:** add an MCP server or custom connector with `https://YOUR-APP/api/mcp`, then sign in.
- **Agents that run a command:** `npx -y mcp-remote https://YOUR-APP/api/mcp`

Then say something like: "On the fuel system chapter, post that the first draft is done and move it to review."

## What it can do

List projects, tasks and members; read a task and its updates; post an update; create, edit, complete or archive projects; manage members, columns, reviewers, checkpoints, links and schedules; delete tasks; change a task's status
(same permission and review rules as the web app); create a task. It cannot manage user accounts or passwords, permanently delete a project, or upload files. Deleting and archiving are marked so AI clients ask before doing them.

A super admin can also ask how people are doing, for example "Who is behind this week?", "Who hasn't done
anything today?" or "How is Priya doing this month?". The assistant uses `team_performance`, which refuses
everyone else. The answers come from task records, so someone working without updating the app looks quiet.

Note: the sign-in token it receives carries the person's normal database access, so only approve
assistants you trust.
