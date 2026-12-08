#include <stdio.h>
#include <sys/prctl.h>
#include <unistd.h>

/* The IDE starts both the debuggee and lldb-dap. With Ubuntu's Yama policy,
   designate the IDE and its debugger children as permitted tracers. */
int main(int argc, char **argv) {
    if (argc < 2) return 2;
    if (prctl(PR_SET_PTRACER, (unsigned long)getppid(), 0UL, 0UL, 0UL) == -1) {
        perror("PR_SET_PTRACER");
        return 1;
    }
    execv(argv[1], argv + 1);
    perror("execv");
    return 1;
}
