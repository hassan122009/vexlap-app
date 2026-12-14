# VexLap — product spec

Short, concrete, and the thing we build from. Arabic UI, EGP, Latin digits,
phone first. One product with three shapes: a school, a tutoring centre, a
private teacher. The shape is chosen at sign-up and changes vocabulary, not
permissions.

## Who uses it, and what they actually do

**School owner / principal.** Owns the timetable, the staff, the money.
Every day: who is absent today, which classes have not been marked, which
guardians owe money, which teacher missed a session. Every month: a report
per class and per student for the parents' meeting.

**School teacher.** Opens the app at the start of a lesson, scans cards or taps
names, is done in under a minute, and needs yesterday's session editable
because the card reader failed.

**Centre owner.** Same as a school owner but groups are smaller, several run in
parallel in different rooms, and money is collected per group per session more
often than monthly. Students often attend more than one group.

**Private teacher.** One person, no staff, no classes. Groups plus private
one-to-one students. Cares about: who came, who paid, and a WhatsApp-ready
summary to send the parent himself.

**Assistant.** Takes attendance and adds students. Must not see money or change
the timetable. Default permissions: attendance on, students on, finance off.

**Guardian.** Signs in and sees one child: attendance, sessions, fees, reports
shared with them. Never sees another family, never sees staff notes.

**Student (older).** Same as guardian but for their own record only.

## The vocabulary switch
| | school | centre | private teacher |
|---|---|---|---|
| unit of students | فصول / فصل | مجموعات / مجموعة | مجموعات / مجموعة |
| staff | مدرسون | مدرسون | لا يوجد |
| money | مصروفات واشتراكات | اشتراكات بالحصة | اشتراكات بالحصة |
One module decides the words (`lib/org.ts`); every screen, empty state and form
label reads from it. No screen may hard-code فصل or مجموعة.

## Core rules the product must get right
1. **Enrolment is the money context.** A student in two groups has two ledgers.
2. **Money is a ledger.** Charges (lesson, book, notes, exam) minus payments,
   balance derived, negative balance is credit carried forward. Prepaid months
   are normal.
3. **Payment plan per group decides charge creation:** monthly → one charge a
   month; per lesson → a charge per attended session; prepaid → credit drawn
   down per session; postpaid → a charge every N sessions.
4. **Sessions come from the timetable.** Weekly slots per group generate
   sessions; a generated session can be cancelled, postponed, or marked as a
   makeup without breaking the timetable.
5. **One attendance row per student per session.** A second card scan in the
   same session is rejected, not duplicated.
6. **The student code is the join key** for cards, scans, receipts and parent
   reports.
7. **Guardians get a link, not a message.** WhatsApp is a `wa.me` link with
   prefilled Arabic text that the teacher sends himself. No automatic sending.
8. **Nothing is deleted silently.** Cancel a session, deactivate a student, mark
   a card lost. History stays readable.

## What every screen needs that we have not built yet
- **Academic year and terms** per org; groups belong to a term; reports are per
  term.
- **Timetable editor**: weekly slots per group, with a conflict warning when two
  groups land on the same slot.
- **Session generation**: create the next N sessions from slots, skip holidays.
- **Attendance detail per student**: homework handed in, performance, recitation
  score and max, a note. Absence threshold (default 3 absences) that flags a
  student and queues a guardian notice.
- **Exams and grades**: an exam belongs to a group, has a max score, and each
  student gets a score. Feeds the parent report.
- **Homework**: assign per session, mark handed in per student.
- **Fees and instalments**: charges with a due date, partial payments, a receipt
  number per payment, and a printed receipt.
- **Staff management**: invite by phone, set role and permissions, deactivate.
- **Settings**: org name, logo, phone, academic year, working days, holidays,
  attendance policy, card template.
- **Exports and backup**: students, attendance and money as CSV; a full JSON
  export per org.
- **Guardian portal**: the child's attendance, fees, and shared reports.
- **Reports**: per student, per group, per period, with sections toggled and a
  closing note, shareable as a link.

## Build order
1. Roles, org type, vocabulary, student phones. *(this pass)*
2. Students screen in the new shell, add-student with a required group picker.
3. Timetable slots and session generation.
4. Attendance with the per-student detail fields.
5. Charges, payments, receipts, balances.
6. Exams, homework, guardian notices.
7. Guardian portal, reports, exports, settings, staff.

## Non-goals for now
Online payments, SMS/WhatsApp automation, native apps, multi-branch accounting.
