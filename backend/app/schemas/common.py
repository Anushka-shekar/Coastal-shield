from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


DataLabel = Literal["SAMPLE_DATA", "DEMO_DATA"]


class SampleMetadata(BaseModel):
    """Metadata clarifying Phase 1 static sample data provenance."""

    data_label: DataLabel = Field(default="SAMPLE_DATA")
    is_live: bool = Field(default=False)
    phase: str = Field(default="Phase 1 - Project Foundation")
    notice: str = Field(
        default="Static sample dataset for Phase 1 UI/API foundation. No live satellite, AIS, or AI feeds connected."
    )
    generated_at: datetime
