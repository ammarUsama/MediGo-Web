# API contract (provisional)
Base URL: http://localhost:3000. JSON responses. GET doctors returns an array, including when paginated. All writes and all question/review routes require local demo mode; no real patient data. IDs below are examples; use actual IDs. POST returns 201; other successful requests return 200. Errors include statusCode and message.
| Method | Path | Example body |
|---|---|---|
| GET | `/doctors` | `—` |
| GET | `/doctors?search=Demo&sort=name&page=1&limit=10` | `—` |
| GET | `/doctors/{{doctorId}}` | `—` |
| POST | `/doctors` | `{"name": "Test Doctor", "specialty": "Demo Cardiology"}` |
| PATCH | `/doctors/{{doctorId}}` | `{"name": "Updated Doctor"}` |
| DELETE | `/doctors/{{doctorId}}` | `—` |
| GET | `/specialties` | `—` |
| GET | `/specialties/{{specialtyId}}` | `—` |
| POST | `/specialties` | `{"name": "Test Specialty"}` |
| PATCH | `/specialties/{{specialtyId}}` | `{"name": "Updated Specialty"}` |
| DELETE | `/specialties/{{specialtyId}}` | `—` |
| POST | `/questions` | `{"patientId": 900002, "specialtyId": 1, "question": "Synthetic question"}` |
| GET | `/questions/patient/900002` | `—` |
| GET | `/questions/doctor/{{doctorId}}` | `—` |
| PATCH | `/questions/{{questionId}}/answer` | `{"doctorId": 1, "answer": "Synthetic answer"}` |
| GET | `/doctors/{{doctorId}}/reviews` | `—` |
| POST | `/doctors/{{doctorId}}/reviews` | `{"patientId": 900002, "rating": 5, "comment": "Synthetic review"}` |
| PATCH | `/reviews/{{reviewId}}` | `{"patientId": 900002, "rating": 4}` |
| DELETE | `/reviews/{{reviewId}}` | `{"patientId": 900002}` |

Doctor: {id,name,specialty}. Specialty: {id,name}. Question: {id,patientId,specialtyId,question,doctorId,answer,createdAt,answeredAt}. Review list: {doctorId,average,count,reviews}; each review contains id,rating,comment,createdAt.

Integration: replace caller-supplied identity with authenticated identity, enforce admin writes and completed booking eligibility, agree on specialty IDs and user foreign keys, configure CORS for approved frontend origin. Do not deploy demo mode.
