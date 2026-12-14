export interface QualificationPatch {
  qualification_level?: string | null;
  specialization?: string | null;
  issuing_institution?: string | null;
  graduation_year?: string | null;
  is_hiring_qualification?: boolean | null;
  notes?: string | null;
}

export interface TrainingPatch {
  course_name?: string | null;
  training_provider?: string | null;
  course_date?: string | null;
  duration_text?: string | null;
  notes?: string | null;
}

export interface AssignmentInput {
  start_date: string;
  end_date?: string | null;
  duration_text?: string | null;
  assigned_position_or_unit?: string | null;
  decision_number?: string | null;
  notes?: string | null;
}

export interface AssignmentEnd {
  end_date: string;
  decision_number?: string | null;
  notes?: string | null;
}

export interface AssignmentRead {
  id: number;
  employee_id: number;
  sequence_number: number;
  action_type: string;
  action_type_label_ar: string | null;
  start_date: string;
  end_date: string | null;
  duration_text: string | null;
  assigned_position_or_unit: string | null;
  decision_number: string | null;
  is_current: boolean;
  notes: string | null;
  has_decision_pdf: boolean;
  created_by_hr_id: number;
  created_at: string;
}