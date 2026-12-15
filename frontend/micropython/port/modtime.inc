#include "py/obj.h"
#include "shared/timeutils/timeutils.h"
static void mp_time_localtime_get(timeutils_struct_time_t *tm) {
    timeutils_seconds_since_epoch_to_struct_time(timeutils_seconds_since_epoch_from_nanoseconds_since_1970((int64_t)adj_epoch_us() * 1000), tm);
}
static mp_obj_t mp_time_time_get(void) {
    return timeutils_obj_from_timestamp(timeutils_seconds_since_epoch_from_nanoseconds_since_1970((int64_t)adj_epoch_us() * 1000));
}
