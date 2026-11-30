---

name: mcpnext-cron
description: Explain, validate, convert and schedule cron expressions with the mcpnext cron MCP server. Use when the user writes or debugs a cron schedule, asks when a job will run, moves a schedule between systems (crontab, Quartz, AWS EventBridge, GitHub Actions, Kubernetes), or worries about jobs running at the same time.
license: MIT
compatibility: Requires the mcpnext cron MCP server (npx @mcpnext/cron) to be connected.
metadata:
server: cron
---

# Working with cron schedules

Never work out cron timing in your head. Models routinely get weekday numbering, day-of-month/day-of-week rules and daylight saving wrong. Use the tools and show the user their output.

## Which tool

| The user wants to                                   | Call            |
| --------------------------------------------------- | --------------- |
| Know what an expression means, or check it is valid | `explain_cron`  |
| See when it will actually run                       | `next_runs`     |
| Move a schedule to another system                   | `convert_cron`  |
| Avoid jobs piling up at the same minute             | `find_overlaps` |

## Writing a new schedule

1. Draft the expression from the user's description.
2. Call `explain_cron` on the draft and compare its description with what the user asked for.
3. Call `next_runs` with the user's time zone (ask for it if unknown; servers often run in UTC) and show the first few runs.
4. Only then hand the expression over, in the dialect of the system it is for.

## Dialects

Always pass `dialect` when you know the target system. Auto-detection cannot tell a 6-field Quartz expression from a 6-field AWS one in every case.

- `unix`: crontab, 5 fields, Sunday is 0 or 7.
- `quartz`: seconds first, 1 = Sunday, needs `?` in day-of-month or day-of-week. Used by Spring and Jenkins-style schedulers.
- `aws`: EventBridge `cron(...)`: minute … year, 1 = Sunday, needs `?`.
- `github-actions`: 5 fields, always UTC, never more often than every 5 minutes, and runs can be delayed.
- `kubernetes`: 5 fields; the time zone goes in `.spec.timeZone`, not in the schedule.

## Pitfalls to point out

- In unix cron, setting both day-of-month and day-of-week means either one matches, not both. `explain_cron` notes this; tell the user.
- A job between 00:00 and 03:59 local time can be skipped or run twice when clocks change. `next_runs` warns about this; suggest UTC or a time outside that window.
- If `convert_cron` refuses, explain why (for example, Quartz cannot express "the 1st or any Monday") and offer two schedules instead.
