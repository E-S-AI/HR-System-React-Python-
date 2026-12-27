import asyncio
from sqlalchemy import text
from app.core.database import SessionLocal, engine

VARIANTS = (
    "قائم على راس عمله",
    "قائم علي رأس عمله",
    "قائم علي راس عمله",
    "قائم على رأس العمل",
    "قائم على راس العمل",
    "قائم علي رأس العمل",
    "قائم علي راس العمل",
    "على رأس عمله",
    "على راس عمله",
    "علي رأس عمله",
    "علي راس عمله",
    "على رأس العمل",
    "على راس العمل",
    "علي رأس العمل",
    "علي راس العمل",
    "قائمة على رأس عملها",
    "قائمة على راس عملها",
    "على رأس عملها",
    "على راس عملها",
)

async def main():
    async with SessionLocal() as db:
        r1 = await db.execute(
            text("""
                UPDATE employees
                SET employment_status = 'قائم على رأس عمله'
                WHERE regexp_replace(trim(employment_status), '\s+', ' ', 'g') = ANY(:vals)
            """),
            {"vals": list(VARIANTS)},
        )
        r2 = await db.execute(
            text("""
                UPDATE employee_change_logs
                SET new_value = 'قائم على رأس عمله'
                WHERE field_name = 'employment_status'
                  AND regexp_replace(trim(new_value), '\s+', ' ', 'g') = ANY(:vals)
            """),
            {"vals": list(VARIANTS)},
        )
        await db.commit()
        print(f"Updated employees: {r1.rowcount}")
        print(f"Updated change_logs: {r2.rowcount}")

        rows = (await db.execute(
            text("""
                SELECT employment_status, COUNT(*)
                FROM employees
                GROUP BY employment_status
                ORDER BY COUNT(*) DESC
            """)
        )).all()
        print("\nالحالات الوظيفية الآن في قاعدة البيانات:")
        for st, cnt in rows:
            print(f"  {st!r}: {cnt}")
    await engine.dispose()

asyncio.run(main())
