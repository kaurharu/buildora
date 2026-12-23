-- 038: Payslips for people on payroll (F6, F7)
-- A payslip has to name the fund the super goes to. Only the name is kept, no member number.
ALTER TABLE employee_records ADD COLUMN super_fund text CHECK (char_length(super_fund) BETWEEN 2 AND 100);
-- Fixed when the pay run is finalised. Empty when nobody had filled it in yet.
ALTER TABLE payslips ADD COLUMN super_fund text;
