"""
CertiNexus AI — Dataset Normalization Adapters
Maps heterogeneous public datasets into the canonical Document AI representation
while preserving original labels, coordinates, and provenance.
"""

from ml.datasets.adapters.doclaynet_adapter import DocLayNetAdapter
from ml.datasets.adapters.publaynet_adapter import PubLayNetAdapter
from ml.datasets.adapters.pubtables_adapter import PubTablesAdapter
from ml.datasets.adapters.pubtabnet_adapter import PubTabNetAdapter
from ml.datasets.adapters.funsd_adapter import FUNSDAdapter
from ml.datasets.adapters.xfund_adapter import XFUNDAdapter
from ml.datasets.adapters.cord_adapter import CORDAdapter
from ml.datasets.adapters.sroie_adapter import SROIEAdapter
from ml.datasets.adapters.rvlcdip_adapter import RVLCDIPAdapter
from ml.datasets.adapters.resume_adapter import ResumeNERAdapter
from ml.datasets.adapters.indic_handwriting_adapter import IndicHandwritingAdapter

ADAPTER_MAP = {
    "doclaynet": DocLayNetAdapter,
    "publaynet": PubLayNetAdapter,
    "pubtables_1m": PubTablesAdapter,
    "pubtabnet": PubTabNetAdapter,
    "funsd": FUNSDAdapter,
    "xfund": XFUNDAdapter,
    "cord": CORDAdapter,
    "sroie": SROIEAdapter,
    "rvl_cdip": RVLCDIPAdapter,
    "resume_ner": ResumeNERAdapter,
    "iiit_indic_hw": IndicHandwritingAdapter,
}
