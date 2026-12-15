# Gibbon v29 timetable sandbox for NamosaAPI

This branch adds a self-contained evaluation tool under `modules/NamosaAPI/sandbox/timetable`. Gibbon owns the schedule. The simulated Moodle side receives dated sessions and supplies the attendance decisions. NamosaAPI maps these decisions into simulated Gibbon class registers and person records. Both directions can be reviewed manually or applied automatically.

The sandbox runs in the browser. It makes no requests to a school, exposes no live API route, requires no Moodle token and never bootstraps the installed Gibbon application. The application's content security policy disables network connections and form submission. It uses a fictitious school, fictional teachers and six anonymous learner aliases per class. Keep real data out of the prototype. Browser storage is local to this origin and profile. Use one tab at a time.

## Run from this branch

Serve only the sandbox directory on a local machine. From the repository root, run

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory modules/NamosaAPI/sandbox/timetable
```

Open [the local planner](http://127.0.0.1:8080/). No build step or dependency installation is needed. The automated checks run with Node.js 20 or later.

```sh
node --test modules/NamosaAPI/sandbox/timetable/timetable.test.mjs
```

## Evaluate the workflow

1. In Grade 7A, select Wednesday, Period 2. Choose Mathematics. Omar Khalid and Room 201 are already allocated to Grade 7B. The editor blocks the assignment and suggests compatible slots. Choose Tuesday, Period 3 and add the lesson.
2. Switch to Teacher and choose Omar Khalid. Check the new session in his timetable. Try the Room view and undo the change. Dragging on desktop moves a lesson. Opening a lesson and editing its time works on touch screens.
3. Use School setup to manage classes, teachers, subjects, rooms and periods. Week settings controls the school, term, Sunday week anchor and active days. Release occupied days and resources before removing them. Clear timetable keeps the school setup and removes the simulated registers. Reset sample data restores all fixtures.
4. In Moodle sync, review and send the timetable. A repeated sync has no work. Reschedule an unmarked lesson and compare the session ID before and after. The ID stays stable. Removing it queues a cancellation.
5. For Grade 7A on Sunday, mark the first learner late in Period 1, import and correct the mark to absent. Import again. In Period 2 mark the same learner present. Inspect both sessions. The first register retains the correction. Unmarked learners have no imported mark.
6. Turn on both automatic switches. An edited timetable now updates Moodle sessions as soon as it is saved. A changed mark is applied to Gibbon immediately when the session is current. Each switch is independent.
7. Export the current schedule or the whole school to CSV, print a timetable, download imported marks or inspect the full JSON snapshot. JSON is an inspection export. There is no restore or upload endpoint.

## Core and custom responsibilities

| Area | Evidence in Gibbon | Sandbox choice |
| --- | --- | --- |
| Timetable structure | [Timetabling guide](https://docs.gibbonedu.org/tutorials/school-setup/timetabling) and [v29 day and date binding](https://github.com/GibbonEdu/core/blob/v29.0.00/modules/Timetable%20Admin/ttDates_addMultiProcess.php) | One weekly pattern with a shared set of periods, one concrete sample week and no holiday calendar. |
| Class and room allocation | [v29 by-class editor](https://github.com/GibbonEdu/core/blob/v29.0.00/modules/Timetable%20Admin/tt_edit_byClass.php) and [assignment writer](https://github.com/GibbonEdu/core/blob/v29.0.00/modules/Timetable%20Admin/tt_edit_day_edit_class_addProcess.php) | Grade 7A is a cohort. A subject and cohort pair represents one course class. One teacher and one room are selected per slot. |
| Viewing and editing | [v29 release notes](https://github.com/GibbonEdu/core/releases/tag/v29.0.00) describe the timetable redesign and visibility layers. | A unified drag editor checks every class, teacher and room for interval overlaps and proposes available alternatives. |
| Attendance | [v29 class attendance processing](https://github.com/GibbonEdu/core/blob/v29.0.00/modules/Attendance/attendance_take_byCourseClassProcess.php) records a class log and per-person class marks. | The sandbox maps Moodle marks to separate class and person logs without writing school-wide daily attendance. |
| External exchange | [Existing NamosaAPI Moodle service](../../src/Moodle/MoodleSyncService.php) contains user, course and enrolment synchronization. | The local [NamosaAPI simulator](namosa.mjs) models session changes, learner mapping, isolated imports, corrections, retries and a small activity log. |

## Adapter boundaries

- `planner.mjs` provides fictional setup, resource and time checks, compatible slots and schedule exports. Every time interval includes the start and excludes the end. Adjacent periods are allowed.
- `namosa.mjs` owns the simulated Moodle replica and the Gibbon attendance projection. `diff` and `publish` handle create, update and cancel for the single preview week. `setMark` and `receive` validate roster membership and codes before applying any writes. The key for a class register is the school-local date, Gibbon course class and timetable row class. A person mark adds the Gibbon person ID and uses Class context. A replay with the same code is a no-op. If a mark is present, changing the session's date, time, class or subject or cancelling the session requires clearing the synthetic marks first.
- `app.mjs` stores changes locally, tracks undo and redo for the current visit and coordinates the two automatic options. The JSON snapshot includes both replicas, synthetic IDs and class logs.

## Before any future integration

The browser model is a reference contract, not a live PHP implementation. The current [attendance repository](../../../../api/v1/repositories/AttendanceRepository.php) looks up a record by student and date in its general writer. Using that for per-period writeback risks updating another lesson on the same day. Keep the daily route separate.

A server adapter would need to read Gibbon's actual date bindings, active enrolments, exceptions and facilities, resolve the school timezone and bind a specific Moodle attendance activity and group to each course class. Use a durable mapping from school, timetable row class and actual occurrence date to Moodle session ID. A reschedule of a dated occurrence needs an explicit update or cancellation policy, especially after attendance is taken. Fixtures reuse a row ID across time changes only because the demo represents one occurrence per row.

Confirm the deployed Moodle attendance plugin's supported operations and status IDs in a test installation. Resolve the Gibbon attendance code and its direction using school configuration. Validate roster and session identities, record an authorized taker, keep an audit trail, and reconcile both the class log and person records in one transaction. Handle retries, stale edits, missing mappings and prior manual marks explicitly. No database schema, production routes, scheduled jobs, identity service or existing synchronization code is changed here.

Inter font files are distributed under the [SIL Open Font License](fonts/OFL.txt).

