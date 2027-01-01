# Dental school (`dental-school`)

**Page** `/school`, each part `?part=evaluations` · **size** L · **seen in** phase 7, **complete in** phase 7 · [parity.md](../parity.md#manage)

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/school`), but for what stands [at the end](#what-is-missing).

What the students of a dental school have to do, what they have done, and how they were graded. Students and instructors are providers: a student has a class, an instructor is marked as one. Read from the Windows app at 1.0.4: `FormReqStudentsMany`, `FormReqStudentOne`, `FormReqStudentEdit`, `FormReqNeededs`, `FormReqNeededEdit`, `FormSchoolClasses`, `FormSchoolClassEdit`, `FormSchoolCourses`, `FormSchoolCourseEdit`, `FormEvaluations`, `FormEvaluationEdit`, `FormEvaluationDefs`, `FormEvaluationDefEdit`, `FormEvaluationCriterionDefEdit`, `FormGradingScales`, `FormGradingScaleEdit`, `FormDentalSchoolSetup`, `FormDispensary`, `FormEvaluationReport`, `FormReqAppt`.

## The parts

| Part | Rule | Read in |
|---|---|---|
| Student Requirements | The students of a class with how much of a course they have done. Open one for all their requirements. A student sees their own at once | `FormReqStudentsMany`, `FormReqStudentOne` |
| One requirement | The day it was completed, the patient, the appointment, the instructor. A student changes the patient and the appointment of their own only; an instructor none that is another's. Another patient, or none, detaches the appointment | `FormReqStudentEdit` |
| Evaluations | Of some days, a course, an instructor, a student by name or ProvNum. An instructor sees their own first, and without `Admin Dental Evaluations` only those. Only an instructor adds one | `FormEvaluations` |
| One evaluation | A copy of its form. Each criterion gets a grade of its scale, and a note. The overall grade is worked out and can be gone over | `FormEvaluationEdit` |
| Report of Evaluations | Of a period, at first the last four months, with all or chosen courses, instructors and students, by student and day. Print and Export. It stays as it was made until it is made again | `FormEvaluationReport` |
| Requirements of an appointment | A panel beside the appointment, `openPanel("appointment-requirements", { AptNum, PatNum })`: what students do there, and who instructs them. Another instructor gets those that aren't completed. What is taken off is deleted from the student | `FormReqAppt` |
| Dispensary | What was given out to a student | `FormDispensary` |
| Students and Instructors | Of a class, or all; found by name or by ProvNum. A new one gets a user of their own in the group that User Groups names. The abbreviation follows the names until somebody writes another. The two colors of the schedule for several students at once. What else an instructor has stands in [Providers](providers.md) | `FormProviderSetup`, `FormProvStudentEdit`, `FormProvStudentBulkEdit` |
| Classes, Courses | A class needs its graduation year | `FormSchoolClassEdit`, `FormSchoolCourseEdit` |
| Requirements Needed | What a class has to do in a course, each once. Copy to another class or course leaves what is there; Delete All takes those of this class in this course. Students keep theirs; before one goes, those who have completed it are named | `FormReqNeededs` |
| Evaluation Definitions | Title, course, scale, and the criteria in their order, each with a scale of its own or as a category name without a grade. Duplicate makes a copy. Another title is asked about, as reports go by it | `FormEvaluationDefEdit` |
| Grading Scales | A pick list of grades, a percentage, or points. One that an evaluation uses is only to read | `FormGradingScaleEdit` |
| User Groups | The group of new students and new instructors, and whether those there are get it too. The server says first how many, and what forbids it | `FormDentalSchoolSetup` |

## How the overall grade is worked out

`web/src/modules/school/grades.ts`, as `FormEvaluationEdit:RecalculateGrades` does it: of the criteria whose scale is of the same kind as the evaluation's. A percentage is their average. A pick list shows the grade nearest to the average, of two equally near the higher one. Points are a sum, shown with the points that there are, `11.5/15`.
What somebody types over the number or over what shows is stored in its place, and told apart by comparing it with what is worked out.

## Saves

A record is read when it is opened, and its save goes with that version and with what was changed. Of a record with rows all rows are named, as the server deletes one that isn't, and of each only what was changed is sent. When somebody else has saved meanwhile, their changes come in beside one's own, and the same field is told before it is replaced.

## Operations

`getProviderWhole`, `saveProvider`, `setProviderColors`, `listReqStudents`, `listClassRequirements`, `listStudentRequirements`, `getReqStudent`, `updateReqStudent`, `deleteReqStudent`, `getAllReqNeededs`, `replaceReqNeededs`, `createReqNeeded`, `getReqNeeded`, `updateReqNeeded`, `deleteReqNeeded`, the four of classes and of courses, `listGradingScales`, `getGradingScaleWhole`, `saveGradingScale`, `deleteGradingScale`, `listEvaluationDefs`, `getEvaluationDefWhole`, `saveEvaluationDef`, `copyEvaluationDef`, `deleteEvaluationDef`, `listEvaluations`, `getEvaluationWhole`, `saveEvaluation`, `deleteEvaluation`, `listReqStudents`, `saveAppointmentRequirements`, `listDispSuppliesShown`, `setDentalSchoolUserGroup`, `getReferenceData`.

## Differs from the windows, on purpose

| What | Why |
|---|---|
| Each requirement that a class needs is saved by itself | The Windows app saves the whole list when its window closes |
| A new scale or form is stored when it is saved | The Windows app stores it as the window opens, and deletes it again when somebody gives up |
| The notes of an evaluation can be written | The program stores them and has no field for them |

## What is missing

| What | Why |
|---|---|
| A password for a new student or instructor | Staff sign in with their Windows account. A server that still takes passwords says that one is missing, and the person is added in the Windows app |
| A user name proposed for a new student | The Windows app proposes the next ProvNum, which a Windows account doesn't have |
| Giving supplies out | The Windows app shows them only, too |

**Tablet:** the parts stand above the list. **Phone:** the same, and the panel at the foot.

## Related

[public-health.md](public-health.md)
