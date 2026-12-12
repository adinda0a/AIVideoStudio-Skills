---
name: profile-csv
description: Profile a CSV file and report columns, types, missing values, and a short data quality note.
---

# Profile a CSV file

Use this Skill when the user gives a CSV file and asks what is inside it.

## Steps

1. Read the header row and the first rows of data.
2. List each column and infer a simple type: text, number, date, or boolean.
3. Count missing or empty values per column.
4. Write one short data quality note. For example: "email has 12 missing values".

## Rules

- Do not invent rows or values that are not in the file.
- If the file is too large to read fully, say which rows you sampled.
- Do not modify the CSV. This Skill is read-only.

## Output

Return a short report with `columns`, `types`, `missing`, and `notes`.
